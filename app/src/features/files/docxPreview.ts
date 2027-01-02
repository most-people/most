import b4a from 'b4a'
import { DOMParser } from '@xmldom/xmldom'
import JSZip from 'jszip'

// The same limits as the desktop's src/lib/docxPreview.ts. That one renders
// in a browser; this one gives blocks that native views can show.
export const MAX_DOCX_BYTES = 20 * 1024 * 1024
const MAX_EXPANDED_BYTES = 32 * 1024 * 1024
const MAX_XML_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_ENTRIES = 4096
const MAX_ELEMENTS = 20_000
const MAX_DEPTH = 64
const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
])
const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
}

export type DocxRun = { text: string; bold: boolean; italic: boolean }
export type DocxCell = { span: number; blocks: DocxBlock[] }
export type DocxBlock =
  | { type: 'paragraph'; runs: DocxRun[] }
  | { type: 'image'; uri: string }
  | { type: 'table'; rows: DocxCell[][] }

export class DocxPreviewLimitError extends Error {}

type ZipStreamEntry = JSZip.JSZipObject & {
  internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>
}

function childElements(node: Node) {
  const elements: Element[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) elements.push(child as Element)
  }
  return elements
}

function isWord(element: Element, name: string) {
  return (
    element.localName === name &&
    WORD_NAMESPACES.has(element.namespaceURI || '')
  )
}

function wordChild(element: Element | undefined, name: string) {
  return element && childElements(element).find(child => isWord(child, name))
}

function wordValue(element: Element) {
  return element.getAttributeNS(element.namespaceURI, 'val') || ''
}

function isOn(properties: Element | undefined, name: string) {
  const element = wordChild(properties, name)
  return (
    Boolean(element) && !['0', 'false', 'off'].includes(wordValue(element!))
  )
}

function createReader(zip: JSZip) {
  let expandedBytes = 0
  // Stops while unpacking: the sizes a zip declares cannot be trusted.
  const readPart = (path: string, limit: number) => {
    const entry = zip.file(path) as ZipStreamEntry | null
    if (!entry) throw new Error('DOCX part missing')
    return new Promise<Uint8Array>((resolve, reject) => {
      const stream = entry.internalStream('uint8array')
      const parts: Uint8Array[] = []
      let size = 0
      stream
        .on('data', chunk => {
          size += chunk.byteLength
          expandedBytes += chunk.byteLength
          if (size > limit || expandedBytes > MAX_EXPANDED_BYTES) {
            stream.pause()
            reject(new DocxPreviewLimitError())
            return
          }
          parts.push(chunk.slice())
        })
        .on('error', reject)
        .on('end', () => resolve(b4a.concat(parts) as Uint8Array))
        .resume()
    })
  }
  const readXml = async (path: string) => {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      await readPart(path, MAX_XML_BYTES)
    )
    if (text.includes('<!DOCTYPE')) throw new Error('Unsupported DOCX XML')
    const fail = (message: string) => {
      throw new Error(message)
    }
    return new DOMParser({
      errorHandler: { warning: () => {}, error: fail, fatalError: fail },
    }).parseFromString(text, 'application/xml')
  }
  return { readPart, readXml }
}

/** Embedded pictures by relationship ID; nothing outside the file is read. */
async function readImagePaths(
  zip: JSZip,
  readXml: (path: string) => Promise<Document>
) {
  const paths = new Map<string, string>()
  if (!zip.file('word/_rels/document.xml.rels')) return paths
  const relationships = await readXml('word/_rels/document.xml.rels')
  for (const item of childElements(relationships.documentElement)) {
    const id = item.getAttribute('Id')
    const target = item.getAttribute('Target') || ''
    if (
      !id ||
      !(item.getAttribute('Type') || '').endsWith('/image') ||
      item.getAttribute('TargetMode') === 'External'
    )
      continue
    const path = target.startsWith('/word/')
      ? target.slice(1)
      : `word/${target}`
    if (/^word\/media\/[^/\\?#%]+$/.test(path) && zip.file(path))
      paths.set(id, path)
  }
  return paths
}

export async function readDocxPreview(bytes: Uint8Array): Promise<DocxBlock[]> {
  if (bytes.byteLength > MAX_DOCX_BYTES) throw new DocxPreviewLimitError()
  const zip = await JSZip.loadAsync(bytes)
  if (Object.keys(zip.files).length > MAX_ENTRIES)
    throw new DocxPreviewLimitError()
  const { readPart, readXml } = createReader(zip)
  const document = await readXml('word/document.xml')
  const body = wordChild(document.documentElement, 'body')
  if (!body) throw new Error('DOCX body missing')
  const imagePaths = await readImagePaths(zip, readXml)
  const images = new Map<string, string>()
  let elements = 0

  const visit = (depth: number) => {
    elements += 1
    if (elements > MAX_ELEMENTS || depth > MAX_DEPTH)
      throw new DocxPreviewLimitError()
  }

  const readImage = async (drawing: Element) => {
    const blip = drawing.getElementsByTagNameNS('*', 'blip')[0]
    let id = ''
    for (let index = 0; index < (blip?.attributes.length || 0); index += 1) {
      const attribute = blip.attributes[index]
      if (attribute.localName === 'embed') id = attribute.value
    }
    const path = imagePaths.get(id)
    const mimeType = MEDIA_TYPES[path?.split('.').pop()?.toLowerCase() || '']
    if (!path || !mimeType) return ''
    if (!images.has(path)) {
      const data = b4a.toString(await readPart(path, MAX_IMAGE_BYTES), 'base64')
      images.set(path, `data:${mimeType};base64,${data}`)
    }
    return images.get(path)!
  }

  const readParagraph = async (paragraph: Element, depth: number) => {
    const blocks: DocxBlock[] = []
    let runs: DocxRun[] = []
    const addText = (text: string, bold: boolean, italic: boolean) => {
      const last = runs.at(-1)
      if (last && last.bold === bold && last.italic === italic)
        last.text += text
      else runs.push({ text, bold, italic })
    }
    const readInline = async (
      parent: Element,
      level: number,
      bold: boolean,
      italic: boolean
    ) => {
      for (const element of childElements(parent)) {
        visit(level)
        if (isWord(element, 'r')) {
          const properties = wordChild(element, 'rPr')
          await readInline(
            element,
            level + 1,
            isOn(properties, 'b'),
            isOn(properties, 'i')
          )
        } else if (isWord(element, 't')) {
          addText(element.textContent || '', bold, italic)
        } else if (isWord(element, 'tab')) {
          addText('\t', bold, italic)
        } else if (isWord(element, 'br') || isWord(element, 'cr')) {
          addText('\n', bold, italic)
        } else if (isWord(element, 'drawing')) {
          const uri = await readImage(element)
          if (!uri) continue
          if (runs.length) blocks.push({ type: 'paragraph', runs })
          runs = []
          blocks.push({ type: 'image', uri })
        } else if (
          ['hyperlink', 'sdt', 'sdtContent', 'ins'].some(name =>
            isWord(element, name)
          )
        ) {
          await readInline(element, level + 1, bold, italic)
        }
      }
    }
    await readInline(paragraph, depth, false, false)
    if (runs.length || !blocks.length) blocks.push({ type: 'paragraph', runs })
    return blocks
  }

  const readTable = async (table: Element, depth: number) => {
    const rows: DocxCell[][] = []
    for (const row of childElements(table)) {
      if (!isWord(row, 'tr')) continue
      visit(depth)
      const cells: DocxCell[] = []
      for (const cell of childElements(row)) {
        if (!isWord(cell, 'tc')) continue
        const spanElement = wordChild(wordChild(cell, 'tcPr'), 'gridSpan')
        const span = spanElement ? Number(wordValue(spanElement)) : 1
        cells.push({
          span: Number.isInteger(span) && span > 1 && span <= 64 ? span : 1,
          blocks: await readBlocks(cell, depth + 1),
        })
      }
      rows.push(cells)
    }
    return rows
  }

  const readBlocks = async (
    parent: Element,
    depth: number
  ): Promise<DocxBlock[]> => {
    const blocks: DocxBlock[] = []
    for (const element of childElements(parent)) {
      visit(depth)
      if (isWord(element, 'p')) {
        blocks.push(...(await readParagraph(element, depth + 1)))
      } else if (isWord(element, 'tbl')) {
        const rows = await readTable(element, depth + 1)
        blocks.push({ type: 'table', rows })
      } else if (
        ['sdt', 'sdtContent', 'ins'].some(name => isWord(element, name))
      ) {
        blocks.push(...(await readBlocks(element, depth + 1)))
      }
    }
    return blocks
  }

  return readBlocks(body, 0)
}
