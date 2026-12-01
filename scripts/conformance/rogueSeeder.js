// A seeder for the file-bad-peer case: it follows most-cid-drive/3
// (file-privacy.md §4) and answers a valid want with a drive whose /<cid>
// holds bytes that do not match the CID, with the length of the real file.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import Hyperswarm from 'hyperswarm'
import { attachCidDriveChannel } from '../../server/src/core/cidDriveExchange.js'
import { getCidInfo } from '../../server/src/core/cidTopic.js'

const require = createRequire(import.meta.url)
const Corestore = require('corestore')
const Hyperdrive = require('hyperdrive')

export async function startRogueSeeder({ cid, wrongBytes, bootstrap }) {
  const { topic, wantKey } = getCidInfo(cid)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-rogue-seed-'))
  const store = new Corestore(directory)
  const drive = new Hyperdrive(store.namespace('rogue'))
  await drive.ready()
  await drive.put(`/${cid}`, wrongBytes)
  const answered = { wants: 0, haves: 0 }

  const swarm = new Hyperswarm({ bootstrap })
  swarm.on('error', () => {})
  swarm.on('connection', conn => {
    conn.on('error', () => {})
    store.replicate(conn)
    attachCidDriveChannel(conn, {
      onWant: (wantTopic, proof, peer) => {
        answered.wants += 1
        if (!peer.verifyWant(wantTopic, proof, wantKey)) return
        answered.haves += 1
        peer.have(wantTopic, drive.key)
      },
      onHave: () => {},
    })
  })
  const discovery = swarm.join(topic, { client: true, server: true })
  await discovery.flushed()
  return {
    answered,
    async stop() {
      await swarm.destroy()
      await drive.close()
      await store.close()
      fs.rmSync(directory, { recursive: true, force: true })
    },
  }
}
