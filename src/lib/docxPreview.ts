import JSZip from 'jszip'

const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024
const MAX_XML_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const WORD_NAMESPACE =
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const STRICT_WORD_NAMESPACE = 'http://purl.oclc.org/ooxml/wordprocessingml/main'
const MEDIA_TYPES = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['bmp', 'image/bmp'],
])

export class DocxPreviewLimitError extends Error {}

type ZipStreamEntry = JSZip.JSZipObject & {
  internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>
}

export function isWordElement(element: Element, name?: string) {
  return (
    (element.namespaceURI === WORD_NAMESPACE ||
      element.namespaceURI === STRICT_WORD_NAMESPACE) &&
    (name === undefined || element.localName === name)
  )
}

export function getEmbeddedImageId(element: Element) {
  return (
    element.getAttributeNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      'embed'
    ) ||
    element.getAttributeNS(
      'http://purl.oclc.org/ooxml/officeDocument/relationships',
      'embed'
    )
  )
}

export async function readDocxPreview(response: Response, signal: AbortSignal) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Empty DOCX response')
  const chunks: BlobPart[] = []
  let bytes = 0
  let finished = false
  try {
    if (Number(response.headers.get('Content-Length')) > MAX_FILE_BYTES) {
      throw new DocxPreviewLimitError()
    }
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) {
        finished = true
        break
      }
      bytes += value.byteLength
      if (bytes > MAX_FILE_BYTES) throw new DocxPreviewLimitError()
      chunks.push(new Uint8Array(value))
    }
  } finally {
    if (!finished) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }

  const zip = await JSZip.loadAsync(await new Blob(chunks).arrayBuffer())
  if (Object.keys(zip.files).length > 4096) throw new DocxPreviewLimitError()
  let expandedBytes = 0

  function readPart(path: string, limit: number, type?: string): Promise<Blob> {
    signal.throwIfAborted()
    const entry = zip.file(path) as ZipStreamEntry | null
    if (!entry) throw new Error('DOCX part missing')
    return new Promise((resolve, reject) => {
      const stream = entry.internalStream('uint8array')
      const parts: BlobPart[] = []
      let size = 0
      function stop(error: unknown) {
        stream.pause()
        signal.removeEventListener('abort', abort)
        reject(error)
      }
      function abort() {
        stop(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
      stream
        .on('data', chunk => {
          size += chunk.byteLength
          expandedBytes += chunk.byteLength
          if (size > limit || expandedBytes > MAX_EXPANDED_BYTES) {
            stop(new DocxPreviewLimitError())
            return
          }
          parts.push(new Uint8Array(chunk))
        })
        .on('error', stop)
        .on('end', () => {
          signal.removeEventListener('abort', abort)
          resolve(new Blob(parts, { type }))
        })
        .resume()
    })
  }

  async function readXml(path: string) {
    const bytes = await (await readPart(path, MAX_XML_BYTES)).arrayBuffer()
    const bom = new DataView(bytes)
    if (bom.byteLength < 2) throw new Error('Empty DOCX XML')
    const encoding =
      bom.getUint16(0) === 0xfffe
        ? 'utf-16le'
        : bom.getUint16(0) === 0xfeff
          ? 'utf-16be'
          : 'utf-8'
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
    if (text.includes('<!DOCTYPE')) throw new Error('Unsupported DOCX XML')
    const xml = new DOMParser().parseFromString(text, 'application/xml')
    if (xml.querySelector('parsererror')) throw new Error('Invalid DOCX XML')
    return xml
  }

  const document = await readXml('word/document.xml')
  const body = Array.from(document.documentElement.children).find(element =>
    isWordElement(element, 'body')
  )
  if (!body) throw new Error('DOCX body missing')
  if (body.getElementsByTagName('*').length > 20_000) {
    throw new DocxPreviewLimitError()
  }

  const images = new Map<string, Blob>()
  if (!zip.file('word/_rels/document.xml.rels')) return { body, images }
  const relationships = await readXml('word/_rels/document.xml.rels')
  const referencedIds = new Set(
    Array.from(body.getElementsByTagNameNS('*', 'blip'), getEmbeddedImageId)
  )
  const imagesByPath = new Map<string, Blob>()
  for (const relationship of relationships.documentElement.children) {
    const id = relationship.getAttribute('Id')
    const target = relationship.getAttribute('Target') || ''
    const type = relationship.getAttribute('Type') || ''
    if (
      !id ||
      !referencedIds.has(id) ||
      !type.endsWith('/image') ||
      relationship.getAttribute('TargetMode') === 'External'
    )
      continue

    // Resolve only the standard package image directory; never fetch URLs.
    const path = target.startsWith('/word/')
      ? target.slice(1)
      : `word/${target}`
    if (!/^word\/media\/[^/\\?#%]+$/.test(path) || !zip.file(path)) continue
    const mimeType = MEDIA_TYPES.get(path.split('.').pop()?.toLowerCase() || '')
    if (!mimeType) continue
    const image =
      imagesByPath.get(path) ||
      (await readPart(path, MAX_IMAGE_BYTES, mimeType))
    imagesByPath.set(path, image)
    images.set(id, image)
  }
  signal.throwIfAborted()
  return { body, images }
}
