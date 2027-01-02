import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'
import { DocxPreviewLimitError, readDocxPreview } from './docxPreview'

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const IMAGE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'

async function createDocx(body: string, files: Record<string, string> = {}) {
  const zip = new JSZip()
  zip.file(
    'word/document.xml',
    `<?xml version="1.0"?><w:document xmlns:w="${WORD}" xmlns:r="urn:r" xmlns:a="urn:a"><w:body>${body}</w:body></w:document>`
  )
  for (const [name, content] of Object.entries(files)) zip.file(name, content)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

const text = (value: string) => `<w:r><w:t>${value}</w:t></w:r>`

test('reads paragraphs, formats and tables', async () => {
  const blocks = await readDocxPreview(
    await createDocx(
      `<w:p>${text('你好 ')}<w:r><w:rPr><w:b/><w:i w:val="0"/></w:rPr><w:t>bold</w:t><w:br/></w:r></w:p>` +
        `<w:p/><w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p>${text('cell')}</w:p></w:tc></w:tr></w:tbl>`
    )
  )
  const plain = { bold: false, italic: false }
  assert.deepEqual(blocks, [
    {
      type: 'paragraph',
      runs: [
        { text: '你好 ', ...plain },
        { text: 'bold\n', bold: true, italic: false },
      ],
    },
    { type: 'paragraph', runs: [] },
    {
      type: 'table',
      rows: [
        [
          {
            span: 2,
            blocks: [{ type: 'paragraph', runs: [{ text: 'cell', ...plain }] }],
          },
        ],
      ],
    },
  ])
})

test('shows embedded pictures and never follows links outside', async () => {
  const drawing = (id: string) =>
    `<w:r><w:drawing><a:blip r:embed="${id}"/></w:drawing></w:r>`
  const relation = (id: string, target: string, extra = '') =>
    `<Relationship Id="${id}" Type="${IMAGE}" Target="${target}" ${extra}/>`
  const blocks = await readDocxPreview(
    await createDocx(
      `<w:p>${drawing('ok')}${drawing('web')}${drawing('up')}</w:p>`,
      {
        'word/media/a.png': 'png',
        'secret.png': 'secret',
        'word/_rels/document.xml.rels': `<Relationships>${relation('ok', 'media/a.png')}${relation('web', 'https://example.com/a.png', 'TargetMode="External"')}${relation('up', '../secret.png')}</Relationships>`,
      }
    )
  )
  assert.deepEqual(blocks, [
    { type: 'image', uri: 'data:image/png;base64,cG5n' },
  ])
})

test('stops at the limits and refuses what is not a document', async () => {
  const limit = DocxPreviewLimitError
  await assert.rejects(
    readDocxPreview(await createDocx(`<w:p>${text('a'.repeat(3e6))}</w:p>`)),
    limit
  )
  await assert.rejects(
    readDocxPreview(await createDocx('<w:p/>'.repeat(20_001))),
    limit
  )
  await assert.rejects(
    readDocxPreview(
      await createDocx('<w:sdt>'.repeat(70) + '</w:sdt>'.repeat(70))
    ),
    limit
  )
  await assert.rejects(readDocxPreview(new TextEncoder().encode('not a zip')))
  const zip = new JSZip()
  zip.file('word/document.xml', '<!DOCTYPE x><x/>')
  await assert.rejects(
    readDocxPreview(await zip.generateAsync({ type: 'uint8array' }))
  )
})
