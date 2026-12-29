import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import assert from 'node:assert/strict'
import b4a from 'b4a'
import createTestnet from 'hyperdht/testnet.js'
import { MobileP2PCore } from './mobile-core.mjs'

const account = {
  address: `0x${'c3'.repeat(20)}`,
  syncKey: `0x${'3c'.repeat(32)}`,
}
const GROUP = 'family-group'

async function waitFor(check, description, timeout = 45000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

// 墨盒 (chatEnabled: false) and MostBox signed in to the same account.
it('an app without chat shares Quick send but not the groups of its account', async t => {
  const testnet = await createTestnet(3)
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'most-no-chat-'))
  const cores = []
  t.after(async () => {
    await Promise.allSettled(cores.map(core => core.stop()))
    await testnet.destroy()
    await fs.rm(directory, { recursive: true, force: true })
  })
  const start = async (name, options = {}) => {
    const core = new MobileP2PCore({
      storagePath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
      ...options,
    })
    cores.push(core)
    await core.start()
    await core.registerAccountSync(account)
    return core
  }
  const listed = (core, id) =>
    core
      .listQuickSend({ address: account.address })
      .items.find(item => item.id === id)
  const groups = core =>
    core.getSnapshot().channels.map(channel => channel.channelId)

  const chat = await start('chat')
  await chat.createChannel({ name: GROUP })
  const files = await start('files', { chatEnabled: false })

  const fromChat = await chat.sendQuickSend({
    address: account.address,
    text: 'hello',
  })
  const received = await waitFor(
    () => listed(files, fromChat.id),
    'the text to reach the app without chat'
  )
  assert.equal(received.text, 'hello')

  const { holding } = await files.publishFile({
    name: 'photo.txt',
    contentBase64: b4a.toString(b4a.from('a small file'), 'base64'),
  })
  const fromFiles = await files.sendQuickSend({
    address: account.address,
    cid: holding.cid,
  })
  await waitFor(
    () => listed(chat, fromFiles.id)?.localAvailable,
    'the small file to be received by itself'
  )

  // Past the delayed reconcile: the group neither came nor was removed.
  await new Promise(resolve => setTimeout(resolve, 1500))
  assert.deepEqual(groups(files), [])
  assert.deepEqual(groups(chat), [GROUP])

  // A third device still gets the group from the account.
  const third = await start('third')
  await waitFor(() => groups(third).includes(GROUP), 'the group to arrive')
})
