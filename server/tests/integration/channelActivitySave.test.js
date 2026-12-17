import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MostBoxEngine } from '../../src/index.js'
import { sendTestMessage } from '../helpers/signedMessage.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function setup(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-activity-'))
  const engine = new MostBoxEngine({
    dataPath: directory,
    disableNetwork: true,
  })
  t.after(async () => {
    await engine.stop().catch(() => {})
    fs.rmSync(directory, { recursive: true, force: true })
  })
  await engine.start()
  const channel = await engine.createChannel('activity-room')
  const savedLastMessageAt = () =>
    JSON.parse(
      fs.readFileSync(path.join(directory, 'channels.json'), 'utf8')
    ).find(item => item.channelKey === channel.channelKey).lastMessageAt
  return { engine, channel, savedLastMessageAt }
}

describe('channel activity save', () => {
  it('coalesces lastMessageAt writes instead of saving on every message', async t => {
    const { engine, savedLastMessageAt } = await setup(t)
    let last
    for (let i = 0; i < 5; i++) {
      last = await sendTestMessage(engine, 'activity-room', `message ${i}`)
    }
    assert.equal(savedLastMessageAt(), '')

    await sleep(2500)
    assert.equal(savedLastMessageAt(), new Date(last.timestamp).toISOString())
  })

  it('writes the pending lastMessageAt on stop', async t => {
    const { engine, savedLastMessageAt } = await setup(t)
    const message = await sendTestMessage(engine, 'activity-room', 'bye')
    await engine.stop()
    assert.equal(
      savedLastMessageAt(),
      new Date(message.timestamp).toISOString()
    )
  })

  it('writes the pending lastMessageAt with the next immediate save', async t => {
    const { engine, channel, savedLastMessageAt } = await setup(t)
    const owner = `0x${'ab'.repeat(20)}`
    await engine.createChannel('activity-room', 'group', {
      ownerAddress: owner,
      displayName: 'Alice',
    })
    const message = await sendTestMessage(engine, 'activity-room', 'hello')
    engine.setChannelRemark(channel.channelKey, 'work', { ownerAddress: owner })
    assert.equal(
      savedLastMessageAt(),
      new Date(message.timestamp).toISOString()
    )
  })
})
