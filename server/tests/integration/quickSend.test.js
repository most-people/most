// Quick send between two engines of one account (docs/protocol/v2/chat.md §8.4).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MostBoxEngine } from '../../src/index.js'
import { chatAccountFromSeed } from '../../src/utils/chatIdentity.js'

const ADDRESS = `0x${'ab'.repeat(20)}`
const OTHER_ADDRESS = `0x${'cd'.repeat(20)}`
const { syncKey } = chatAccountFromSeed(`0x${'11'.repeat(32)}`)
const otherKey = chatAccountFromSeed(`0x${'22'.repeat(32)}`).syncKey

async function waitFor(check, description, timeout = 20000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

async function pair(context) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-quick-send-'))
  const engines = []
  const connections = []
  context.after(async () => {
    for (const connection of connections) connection.close()
    for (const engine of engines) await engine.stop()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const make = async name => {
    const engine = new MostBoxEngine({
      dataPath: path.join(directory, name),
      disableNetwork: true,
    })
    engines.push(engine)
    await engine.start()
    return engine
  }
  const first = await make('first')
  const second = await make('second')
  await first.registerAccountSync(ADDRESS, syncKey)
  await second.registerAccountSync(ADDRESS, syncKey)
  connections.push(first.replicateWith(second))
  return { first, second, make, connections }
}

describe('quick send', () => {
  it('sends text to the account’s other device and deletes it everywhere', async t => {
    const { first, second } = await pair(t)
    const sent = await first.sendQuickSend(ADDRESS, { text: 'hello phone' })
    assert.equal(sent.mine, true)
    assert.equal(sent.type, 'text')

    const received = await waitFor(
      () =>
        second.listQuickSend(ADDRESS).items.find(item => item.id === sent.id),
      'the text to reach the second engine'
    )
    assert.equal(received.text, 'hello phone')
    assert.equal(received.mine, false)
    assert.ok(['windows', 'macos', 'linux'].includes(received.from.platform))

    await second.deleteQuickSend(ADDRESS, sent.id)
    await waitFor(
      () => first.listQuickSend(ADDRESS).items.length === 0,
      'the deletion to reach the first engine'
    )
    await assert.rejects(second.deleteQuickSend(ADDRESS, sent.id), {
      code: 'NOT_FOUND',
    })
  })

  it('fetches a small file on the other device by itself', async t => {
    const { first, second } = await pair(t)
    const content = Buffer.alloc(256 * 1024).map((_, i) => i % 251)
    const published = await first.publishFile(content, 'photo.jpg', {
      ownerAddress: ADDRESS,
    })
    const sent = await first.sendQuickSend(ADDRESS, { cid: published.cid })
    assert.equal(sent.fileName, 'photo.jpg')
    assert.equal(sent.size, content.length)

    const received = await waitFor(
      () =>
        second
          .listQuickSend(ADDRESS)
          .items.find(item => item.id === sent.id && item.localAvailable),
      'the second engine to download the file'
    )
    assert.equal(received.cid, published.cid)
    assert.deepEqual(
      (await second.readFileRaw(published.cid, { ownerAddress: ADDRESS }))
        .buffer,
      content
    )
    assert.ok(second.listHoldings().some(h => h.cid === published.cid))
  })

  it('does not fetch a deleted file again after a restart', async t => {
    const { first, second, make, connections } = await pair(t)
    const content = Buffer.from('deleted after it arrived')
    const published = await first.publishFile(content, 'note.txt', {
      ownerAddress: ADDRESS,
    })
    const sent = await first.sendQuickSend(ADDRESS, { cid: published.cid })
    await waitFor(
      () =>
        second
          .listQuickSend(ADDRESS)
          .items.find(item => item.id === sent.id && item.localAvailable),
      'the second engine to download the file'
    )
    await second.deletePublishedFile(published.cid, { ownerAddress: ADDRESS })
    assert.ok(!second.listHoldings().some(h => h.cid === published.cid))

    for (const connection of connections.splice(0)) connection.close()
    await second.stop()
    const restarted = await make('second')
    connections.push(first.replicateWith(restarted))
    await waitFor(
      () =>
        restarted
          .listQuickSend(ADDRESS)
          .items.some(item => item.id === sent.id),
      'the restarted engine to read the item'
    )
    await new Promise(resolve => setTimeout(resolve, 1500))
    assert.ok(!restarted.listHoldings().some(h => h.cid === published.cid))
  })

  it('keeps a file whose name is taken under a numbered name', async t => {
    const { first, second } = await pair(t)
    await second.publishFile(Buffer.from('the older photo'), 'photo.jpg', {
      ownerAddress: ADDRESS,
    })
    const published = await first.publishFile(
      Buffer.from('the newer photo'),
      'photo.jpg',
      { ownerAddress: ADDRESS }
    )
    // Sending another photo.jpg publishes it under a numbered name too.
    await assert.rejects(
      first.publishFile(Buffer.from('a third photo'), 'photo.jpg', {
        ownerAddress: ADDRESS,
      }),
      { code: 'CONFLICT' }
    )
    const third = await first.publishFile(
      Buffer.from('a third photo'),
      'photo.jpg',
      { ownerAddress: ADDRESS, renameOnConflict: true }
    )
    assert.equal(third.fileName, 'photo (1).jpg')
    const sent = await first.sendQuickSend(ADDRESS, { cid: published.cid })
    await waitFor(
      () =>
        second
          .listQuickSend(ADDRESS)
          .items.find(item => item.id === sent.id && item.localAvailable),
      'the second engine to download the file'
    )
    const names = second
      .listPublishedFiles({ ownerAddress: ADDRESS })
      .map(file => file.fileName)
      .sort()
    assert.deepEqual(names, ['photo (1).jpg', 'photo.jpg'])
  })

  it('keeps accounts apart and needs account sync', async t => {
    const { first, make, connections } = await pair(t)
    const stranger = await make('stranger')
    await stranger.registerAccountSync(OTHER_ADDRESS, otherKey)
    connections.push(first.replicateWith(stranger))
    await first.sendQuickSend(ADDRESS, { text: 'only mine' })
    await new Promise(resolve => setTimeout(resolve, 500))
    assert.deepEqual(stranger.listQuickSend(OTHER_ADDRESS).items, [])

    assert.throws(() => stranger.listQuickSend(ADDRESS), {
      code: 'ACCOUNT_SYNC_REQUIRED',
    })
    await assert.rejects(
      first.sendQuickSend(ADDRESS, {
        cid: 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy',
      }),
      /Publish the file/
    )
    await assert.rejects(first.sendQuickSend(ADDRESS, { text: '   ' }), {
      code: 'VALIDATION_ERROR',
    })
  })
})
