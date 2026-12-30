import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import assert from 'node:assert/strict'
import b4a from 'b4a'
import createTestnet from 'hyperdht/testnet.js'
import { MobileP2PCore } from './mobile-core.mjs'

const account = {
  address: `0x${'c4'.repeat(20)}`,
  syncKey: `0x${'4c'.repeat(32)}`,
}

async function waitFor(check, description, timeout = 45000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  assert.fail(`Timed out waiting for ${description}`)
}

it('a file deleted while keep-all downloads others is not fetched', async t => {
  const testnet = await createTestnet(3)
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'most-keep-all-'))
  const cores = []
  t.after(async () => {
    await Promise.allSettled(cores.map(core => core.stop()))
    await testnet.destroy()
    await fs.rm(directory, { recursive: true, force: true })
  })
  const start = async name => {
    const core = new MobileP2PCore({
      storagePath: path.join(directory, name),
      bootstrap: testnet.bootstrap,
    })
    cores.push(core)
    await core.start()
    await core.registerAccountSync(account)
    return core
  }

  const publisher = await start('publisher')
  const cids = []
  for (const name of ['a.txt', 'b.txt', 'c.txt']) {
    const { holding } = await publisher.publishFile({
      name,
      contentBase64: b4a.toString(b4a.from(name), 'base64'),
    })
    cids.push(holding.cid)
  }

  const phone = await start('phone')
  await waitFor(
    () => phone.getAccountSyncStatus(account).missingFiles === 3,
    'the file list to arrive'
  )
  const attempts = []
  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  phone.downloadLink = async ({ link }) => {
    attempts.push(cids.find(cid => link.includes(cid)))
    await gate
  }
  await phone.registerAccountSync({ ...account, keepAllFiles: true })
  await waitFor(() => attempts.length === 1, 'the first download')

  const [deleted, kept] = cids.filter(cid => cid !== attempts[0])
  await phone.deleteHolding({ cid: deleted })
  release()
  await waitFor(() => attempts.includes(kept), 'the file that was kept')
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(attempts.includes(deleted), false)
})
