// Inputs and edge cases of CID calculation, link parsing and collection
// CIDs that the main CID tests leave open (found by mutation testing,
// scripts/mutation/stryker.cid.json).
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CID } from 'multiformats/cid'
import { sha512 } from 'multiformats/hashes/sha2'
import { identity } from 'multiformats/hashes/identity'
import {
  MOST_LINK_ERROR_CODES,
  calculateCid,
  calculateDirectoryCid,
  parseMostLink,
  validateCidString,
} from '../../src/core/cid.js'

const HELLO_CID = 'bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e'
const RAW_CODEC = 0x55

describe('calculateCid inputs', () => {
  let tmpDir
  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cid-inputs-'))
  })
  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('gives the same CID for a file path, a Buffer and an async iterable', async () => {
    const filePath = path.join(tmpDir, 'hello.txt')
    fs.writeFileSync(filePath, 'hello world')

    const fromPath = await calculateCid(filePath)
    const fromBuffer = await calculateCid(Buffer.from('hello world'))
    const fromIterable = await calculateCid(
      (async function* () {
        yield Buffer.from('hello ')
        yield Buffer.from('world')
      })()
    )

    assert.strictEqual(fromPath.cid.toString(), HELLO_CID)
    assert.strictEqual(fromBuffer.cid.toString(), HELLO_CID)
    assert.strictEqual(fromIterable.cid.toString(), HELLO_CID)
  })

  it('reports the byte size for paths and Buffers, 0 for iterables', async () => {
    const filePath = path.join(tmpDir, 'sized.bin')
    fs.writeFileSync(filePath, Buffer.alloc(1234, 7))

    assert.strictEqual((await calculateCid(filePath)).size, 1234)
    assert.strictEqual((await calculateCid(Buffer.alloc(99))).size, 99)
    assert.strictEqual(
      (
        await calculateCid(
          (async function* () {
            yield Buffer.alloc(5)
          })()
        )
      ).size,
      0
    )
  })

  it('fails with the read error for a missing file', async () => {
    await assert.rejects(
      calculateCid(path.join(tmpDir, 'missing.bin')),
      err =>
        err.message.startsWith('Failed to calculate CID: ') &&
        err.message.includes('ENOENT')
    )
  })
})

describe('CID and link validation edges', () => {
  it('keeps the error code strings stable', () => {
    assert.deepStrictEqual(MOST_LINK_ERROR_CODES, {
      CID_EMPTY: 'cid_empty',
      INVALID_CID_FORMAT: 'invalid_cid_format',
      CID_V1_REQUIRED: 'cid_v1_required',
      CID_DIGEST_LENGTH: 'cid_digest_length',
      LINK_EMPTY: 'link_empty',
      INVALID_URL: 'invalid_url',
      INVALID_PROTOCOL: 'invalid_protocol',
      UNSUPPORTED_PATH: 'unsupported_path',
      UNSUPPORTED_QUERY_PARAM: 'unsupported_query_param',
    })
  })

  it('rejects CID v1 whose digest is not 32 bytes', async () => {
    const long = CID.createV1(
      RAW_CODEC,
      await sha512.digest(Buffer.from('x'))
    ).toString()
    const short = CID.createV1(
      RAW_CODEC,
      identity.digest(Buffer.from('abc'))
    ).toString()

    for (const cid of [long, short]) {
      assert.deepStrictEqual(validateCidString(cid), {
        valid: false,
        errorCode: MOST_LINK_ERROR_CODES.CID_DIGEST_LENGTH,
      })
      assert.deepStrictEqual(parseMostLink(`most://${cid}`), {
        cid: '',
        errorCode: MOST_LINK_ERROR_CODES.CID_DIGEST_LENGTH,
      })
    }
  })

  it('treats a blank or non-string link as empty', () => {
    for (const input of ['', '   \n', null, undefined, 42]) {
      assert.deepStrictEqual(parseMostLink(input), {
        cid: '',
        errorCode: MOST_LINK_ERROR_CODES.LINK_EMPTY,
      })
    }
  })

  it('strips any number of trailing slashes before a query', () => {
    for (const input of [
      `most://${HELLO_CID}//?filename=x`,
      `https://example.com/s/${HELLO_CID}//?filename=x`,
      `https://example.com/s/${HELLO_CID}/?filename=x`,
    ]) {
      assert.deepStrictEqual(parseMostLink(input), {
        cid: HELLO_CID,
        fileName: 'x',
      })
    }
  })

  it('takes the last non-empty path segment of a web link', () => {
    assert.deepStrictEqual(
      parseMostLink(`https://example.com/s/${HELLO_CID}/`),
      { cid: HELLO_CID, fileName: HELLO_CID }
    )
    assert.deepStrictEqual(parseMostLink(`/s//${HELLO_CID}`), {
      cid: HELLO_CID,
      fileName: HELLO_CID,
    })
  })

  it('takes the host only for most: links', () => {
    for (const input of [
      `https://${HELLO_CID}/?filename=x`,
      `most://${HELLO_CID}/x/?filename=y`,
    ]) {
      assert.strictEqual(
        parseMostLink(input).errorCode,
        MOST_LINK_ERROR_CODES.INVALID_CID_FORMAT,
        input
      )
    }
  })

  it('does not throw on text that is not a URL', () => {
    assert.deepStrictEqual(parseMostLink('http://['), {
      cid: '',
      errorCode: MOST_LINK_ERROR_CODES.INVALID_CID_FORMAT,
    })
  })

  it('does not take the host of a most: link that has a path', () => {
    assert.strictEqual(
      parseMostLink(`most://${HELLO_CID}/extra?filename=x`).errorCode,
      MOST_LINK_ERROR_CODES.INVALID_CID_FORMAT
    )
  })
})

describe('calculateDirectoryCid inputs', () => {
  const file = (p, text = p) => ({ path: p, content: Buffer.from(text) })

  it('gives each child the CID it has as a single file', async () => {
    const result = await calculateDirectoryCid([
      file('Show/a.txt', 'hello world'),
      file('Show/b.txt', 'second'),
    ])
    assert.deepStrictEqual(result.files, [
      { path: 'a.txt', cid: HELLO_CID, size: 11 },
      {
        path: 'b.txt',
        cid: (await calculateCid(Buffer.from('second'))).cid.toString(),
        size: 6,
      },
    ])
    assert.strictEqual(result.totalSize, 17)
    assert.ok(result.size > result.totalSize)
    assert.ok([...result.blocks.values()].every(Buffer.isBuffer))
  })

  // Also rebuilt by hand with @ipld/dag-pb and ipfs-unixfs (directory
  // nodes, links sorted by name, raw leaves), without the importer; kubo
  // was not available to confirm it.
  it('pins the collection CID', async () => {
    const result = await calculateDirectoryCid([
      file('Show/a.txt', 'hello world'),
      file('Show/sub/b.txt', 'second'),
    ])
    assert.strictEqual(
      result.cid.toString(),
      'bafybeihimfmaxenlxhj3y4l37gun4u7r5oqqjptjdtwtxmlm2oxva256vi'
    )
    assert.strictEqual(result.rootPath, 'Show')
    assert.deepStrictEqual(
      result.files.map(item => item.path),
      ['a.txt', 'sub/b.txt']
    )
  })

  it('keeps only dag-pb blocks and can read them back', async () => {
    const result = await calculateDirectoryCid([
      file('Show/sub/b.txt', 'second'),
    ])
    assert.ok(result.blocks.size >= 2)
    for (const key of result.blocks.keys()) {
      assert.strictEqual(CID.parse(key).code, 0x70)
    }
    assert.ok(result.blocks.has(result.cid.toString()))
  })

  it('rejects files that are not inside one top-level folder', async () => {
    // The importer would return the last top-level folder only, so the CID
    // would leave the other files out.
    for (const files of [
      [file('one/a.txt'), file('two/b.txt')],
      [file('a.txt'), file('b.txt')],
      [file('a.txt')],
      [file('Show/a.txt'), file('b.txt')],
    ]) {
      await assert.rejects(
        calculateDirectoryCid(files),
        /^Error: Collection files must be inside one top-level folder$/
      )
    }
  })

  it('normalizes backslashes, empty and "." segments', async () => {
    const plain = await calculateDirectoryCid([
      file('Show/a/b.txt', 'x'),
      file('Show/c.txt', 'y'),
    ])
    const messy = await calculateDirectoryCid([
      file('Show\\a\\.\\b.txt', 'x'),
      file('  ./Show//c.txt ', 'y'),
    ])
    assert.strictEqual(messy.cid.toString(), plain.cid.toString())
  })

  it('reads string content as a file path', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'most-dir-cid-'))
    try {
      const filePath = path.join(dir, 'a.txt')
      fs.writeFileSync(filePath, 'hello world')
      const result = await calculateDirectoryCid([
        { path: 'Show/a.txt', content: filePath },
        file('Show/b.txt', 'second'),
      ])
      assert.strictEqual(result.files[0].cid, HELLO_CID)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('takes Uint8Array and async iterable content as bytes', async () => {
    async function* chunks() {
      yield new TextEncoder().encode('sec')
      yield new TextEncoder().encode('ond')
    }
    const result = await calculateDirectoryCid([
      { path: 'Show/a.txt', content: new TextEncoder().encode('hello world') },
      { path: 'Show/b.txt', content: chunks() },
    ])
    const expected = await calculateDirectoryCid([
      file('Show/a.txt', 'hello world'),
      file('Show/b.txt', 'second'),
    ])
    assert.strictEqual(result.cid.toString(), expected.cid.toString())
    assert.strictEqual(result.files[0].cid, HELLO_CID)
  })

  it('rejects missing input, paths and content', async () => {
    for (const files of [undefined, [], 'Show/a.txt']) {
      await assert.rejects(
        calculateDirectoryCid(files),
        /^Error: Collection files are required$/
      )
    }
    for (const badPath of [undefined, '', '   ', '.', './/']) {
      await assert.rejects(
        calculateDirectoryCid([{ path: badPath, content: Buffer.from('x') }]),
        /^Error: Collection path is required$/
      )
    }
    for (const badPath of ['/etc/a.txt', 'C:/a.txt', 'c:\\a.txt']) {
      await assert.rejects(
        calculateDirectoryCid([{ path: badPath, content: Buffer.from('x') }]),
        /Absolute collection paths are not allowed/
      )
    }
    for (const content of [undefined, null]) {
      await assert.rejects(
        calculateDirectoryCid([{ path: 'Show/a.txt', content }]),
        /Collection file content is required: Show\/a\.txt/
      )
    }
    await assert.rejects(
      calculateDirectoryCid([null]),
      /Collection path is required/
    )
  })

  it('lists child files in path order whatever the input order', async () => {
    const result = await calculateDirectoryCid([
      file('Show/b.txt'),
      file('Show/a.txt'),
    ])
    assert.deepStrictEqual(
      result.files.map(item => item.path),
      ['a.txt', 'b.txt']
    )
  })

  it('rejects a top-level file named like the folder', async () => {
    await assert.rejects(
      calculateDirectoryCid([file('Show/a.txt'), file('Show')]),
      /^Error: Collection files must be inside one top-level folder$/
    )
  })

  it('accepts a drive-letter-like name that is not absolute', async () => {
    const result = await calculateDirectoryCid([
      file('Show/C:a.txt'),
      file('Show/C:/b.txt'),
    ])
    assert.deepStrictEqual(
      result.files.map(item => item.path),
      ['C:/b.txt', 'C:a.txt']
    )
  })
})
