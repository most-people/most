import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { saveFileToLocal } from '../lib/saveLocalFile.ts'

const CONTENT = new Uint8Array(3000).map((_, i) => i % 251)

function setUp({
  failAfter = Infinity,
  length = CONTENT.length,
  size = 0,
} = {}) {
  const events = []
  const written = []
  const handle = {
    async createWritable() {
      return {
        async write(chunk) {
          events.push('write')
          written.push(...chunk)
        },
        async close() {
          events.push('close')
        },
        async abort() {
          events.push('abort')
        },
      }
    },
    async getFile() {
      return { size }
    },
    async remove() {
      events.push('remove')
    },
  }
  const options = {
    cid: 'cid',
    fileName: 'folder/movie.mp4',
    getFileDownloadUrl: cid => `http://node/api/files/${cid}/download`,
    loadFailedMessage: 'load failed',
    async fetchFile(_url, { signal } = {}) {
      events.push('fetch')
      let sent = 0
      const body = new ReadableStream(
        {
          pull(controller) {
            if (signal?.aborted) return controller.error(signal.reason)
            if (sent >= failAfter) {
              return controller.error(new TypeError('network error'))
            }
            if (sent >= CONTENT.length) return controller.close()
            controller.enqueue(CONTENT.slice(sent, sent + 1000))
            sent += 1000
          },
        },
        { highWaterMark: 0 }
      )
      return new Response(body, { headers: { 'content-length': `${length}` } })
    },
    async showSaveFilePicker({ suggestedName }) {
      events.push(`pick ${suggestedName}`)
      return handle
    },
  }
  return { events, written, options }
}

describe('save a file to this device', () => {
  it('asks where to save in the click itself, before the download', async () => {
    const { events, written, options } = setUp()
    const progress = []
    const result = saveFileToLocal({
      ...options,
      onProgress: value => progress.push(value),
    })
    // Still in the click handler: a later call would be refused by browsers.
    assert.deepEqual(events, ['pick movie.mp4'])

    assert.deepEqual(await result, { method: 'picker' })
    assert.deepEqual(events.slice(1), [
      'fetch',
      'write',
      'write',
      'write',
      'close',
    ])
    assert.deepEqual(written, [...CONTENT])
    assert.deepEqual(progress.at(0), { loadedBytes: 0, totalBytes: 3000 })
    assert.deepEqual(progress.at(-1), { loadedBytes: 3000, totalBytes: 3000 })
  })

  it('does not download when the user closes the picker', async () => {
    const { events, options } = setUp()
    options.showSaveFilePicker = async () => {
      throw new DOMException('closed', 'AbortError')
    }
    await assert.rejects(saveFileToLocal(options), { name: 'AbortError' })
    assert.deepEqual(events, [])
  })

  it('drops the partial file when the connection breaks', async () => {
    const { events, options } = setUp({ failAfter: 1000 })
    await assert.rejects(saveFileToLocal(options), /network error/)
    assert.deepEqual(events.slice(-2), ['abort', 'remove'])
    assert.ok(!events.includes('close'))
  })

  it('keeps an existing file that was going to be replaced', async () => {
    const { events, options } = setUp({ failAfter: 1000, size: 42 })
    await assert.rejects(saveFileToLocal(options), /network error/)
    assert.equal(events.at(-1), 'abort')
  })

  it('rejects a file that ends early', async () => {
    const { events, options } = setUp({ length: 4000 })
    await assert.rejects(saveFileToLocal(options), /load failed/)
    assert.ok(!events.includes('close'))
  })

  it('stops when cancelled', async () => {
    const { events, options } = setUp()
    const controller = new AbortController()
    await assert.rejects(
      saveFileToLocal({
        ...options,
        signal: controller.signal,
        onProgress: ({ loadedBytes }) => {
          if (loadedBytes === 1000) controller.abort()
        },
      }),
      { name: 'AbortError' }
    )
    assert.equal(events.filter(event => event === 'write').length, 1)
    assert.ok(events.includes('abort'))
  })

  it('downloads the whole file without a save picker', async () => {
    const { options } = setUp()
    let saved = null
    const anchor = { click() {} }
    const result = await saveFileToLocal({
      ...options,
      showSaveFilePicker: null,
      documentRef: {
        createElement: () => anchor,
        body: { appendChild() {}, removeChild() {} },
      },
      urlApi: {
        createObjectURL(blob) {
          saved = blob
          return 'blob:test'
        },
        revokeObjectURL() {},
      },
    })
    assert.deepEqual(result, { method: 'download' })
    assert.equal(anchor.download, 'movie.mp4')
    assert.deepEqual(new Uint8Array(await saved.arrayBuffer()), CONTENT)
  })
})
