import { it } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'
import { createRequire } from 'node:module'
import b4a from 'b4a'
import { Wallet } from 'ethers'
import {
  sendTestMessage,
  presenceOptions,
  updateTestProfile,
} from '../server/tests/helpers/signedMessage.js'
import {
  signedInput,
  signProfile,
  signPresence,
  defaultWallet,
} from '../app/backend/signed-message.test-helper.mjs'
import { calculateCid } from '../server/src/core/cid.js'
import {
  CHANNEL as PEER_LOSS_CHANNEL,
  runPeerLossScenario,
} from '../server/tests/helpers/peerLossScenario.js'
import { getCidInfo } from '../server/src/core/cidTopic.js'
import {
  channelTopics,
  resolveChannelHandle,
} from '../server/src/core/channelKeysV2.js'
import { createRandomChannelId } from '../server/src/core/chatRoom.js'

// createSwarm below gives the mobile core this package's Hyperswarm.
const DHT = createRequire(createRequire(import.meta.url).resolve('hyperswarm'))(
  'hyperdht'
)

async function announcedKeys(testnet, cid) {
  const keys = new Set()
  for await (const reply of testnet.nodes[0].lookup(getCidInfo(cid).topic)) {
    for (const peer of reply.peers) {
      keys.add(b4a.toString(peer.publicKey, 'hex'))
    }
  }
  return keys
}

async function readHolding(core, cid) {
  const { filePath } = await core.exportHolding({ cid })
  return fs.readFileSync(filePath)
}

it(
  'mobile core finds the seed after its first topic lookup missed it',
  { timeout: 120000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-miss-'))
    const testnet = await createTestnet(3)
    const original = {
      announce: DHT.prototype.announce,
      lookup: DHT.prototype.lookup,
    }
    const nodes = []
    t.after(async () => {
      Object.assign(DHT.prototype, original)
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const content = Buffer.from('found by the mobile core on a later lookup')
    const { topic } = getCidInfo((await calculateCid(content)).cid.toString())
    // Every query the mobile core makes for the topic in its first 3 seconds
    // returns no peers, so only a later lookup can find the desktop. The
    // desktop's DHT is left alone.
    const desktopDhts = new Set()
    let mobileStartedAt = 0
    let missed = 0
    for (const method of ['announce', 'lookup']) {
      DHT.prototype[method] = function (...args) {
        const query = original[method].apply(this, args)
        if (!b4a.equals(args[0], topic)) return query
        if (!mobileStartedAt) desktopDhts.add(this)
        if (
          !mobileStartedAt ||
          desktopDhts.has(this) ||
          Date.now() - mobileStartedAt > 3000
        ) {
          return query
        }
        missed += 1
        return {
          get closestNodes() {
            return query.closestNodes
          },
          destroy: () => query.destroy(),
          async *[Symbol.asyncIterator]() {
            for await (const data of query) yield { ...data, peers: [] }
          },
        }
      }
    }

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap: testnet.bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    const { cid } = await desktop.publishFile(content, 'late.txt')
    mobileStartedAt = Date.now()
    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options =>
        new Hyperswarm({ ...options, bootstrap: testnet.bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)
    const download = await mobile.downloadLink({
      link: `most://${cid}?filename=late.txt`,
      timeout: 20000,
    })
    assert.ok(missed > 0)
    assert.deepEqual(await readHolding(mobile, download.holding.cid), content)
    // The HyperDHT path patch labels the mobile core's connections too.
    const { node } = mobile.getSnapshot()
    assert.ok(node.peerCount > 0)
    assert.equal(
      Object.values(node.connectionPaths).reduce((a, b) => a + b, 0),
      node.peerCount
    )
    assert.equal(node.connectionPaths.unknown, 0)
  }
)

// Desktop engine and mobile core are separate implementations of the CID
// drive protocol; they must exchange files in both directions over a real
// (local) DHT.
it(
  'transfers files between the desktop engine and the mobile core',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-core-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []

    try {
      const desktop = new MostBoxEngine({
        dataPath: path.join(directory, 'desktop'),
        bootstrap,
        downloadTimeout: 30000,
      })
      await desktop.start()
      nodes.push(desktop)

      const mobile = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await mobile.start()
      nodes.push(mobile)

      const fromDesktop = Buffer.from('published by the desktop engine')
      const desktopPublished = await desktop.publishFile(
        fromDesktop,
        'desktop.txt'
      )
      const mobileDownload = await mobile.downloadLink({
        link: `most://${desktopPublished.cid}?filename=desktop.txt`,
        timeout: 30000,
      })
      assert.deepEqual(
        await readHolding(mobile, mobileDownload.holding.cid),
        fromDesktop
      )
      assert.equal(mobileDownload.holding.cid, desktopPublished.cid)

      const fromMobile = Buffer.from('published by the mobile core')
      const mobilePublished = await mobile.publishFile({
        name: 'mobile.txt',
        contentBase64: fromMobile.toString('base64'),
      })
      const desktopDownload = await desktop.downloadFile(
        mobilePublished.transfer.link,
        null,
        { timeout: 30000 }
      )
      assert.equal(desktopDownload.localAvailable, true)
      assert.deepEqual(
        (await desktop.readFileRaw(mobilePublished.holding.cid)).buffer,
        fromMobile
      )
    } finally {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  }
)

async function waitForMessage(read, content, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const messages = await read()
    if (messages.some(message => message.content === content)) return
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  assert.fail(`Timed out waiting for message: ${content}`)
}

async function waitForChannelState(check, description) {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.fail('Timed out waiting for ' + description)
}

// Protocol v2 channels (docs/protocol/v2/channel-keys.md): both cores must
// derive the same topics and proofs from a channel handle and exchange
// messages over a real (local) DHT, for a private credential and a public name.
it(
  'exchanges chat messages between the desktop engine and the mobile core',
  { timeout: 180000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-chat-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    const ownerWallet = Wallet.createRandom()
    const owner = ownerWallet.address.toLowerCase()

    try {
      const desktop = new MostBoxEngine({
        dataPath: path.join(directory, 'desktop'),
        bootstrap,
      })
      await desktop.start()
      nodes.push(desktop)
      const mobile = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await mobile.start()
      nodes.push(mobile)

      const randomId = createRandomChannelId()
      for (const handle of [randomId, 'cross-core-named']) {
        const desktopChannel = await desktop.createChannel(handle, 'group', {
          ownerAddress: owner,
        })
        const mobileChannel = await mobile.createChannel({ name: handle })
        assert.equal(mobileChannel.channelKey, desktopChannel.channelKey)

        await sendTestMessage(desktop, handle, `desktop says hi in ${handle}`, {
          signer: ownerWallet,
          ownerAddress: owner,
          authorName: 'Desktop',
        })
        // Each side verifies the other's device signature (signatures.md §4.4).
        await mobile.sendChannelMessage(
          await signedInput(mobile, {
            channelName: handle,
            authorName: 'Android',
            content: `mobile says hi in ${handle}`,
          })
        )

        await waitForMessage(
          () => mobile.getChannelMessages({ channelName: handle }),
          `desktop says hi in ${handle}`
        )
        await waitForMessage(
          () => desktop.getChannelMessages(handle, { ownerAddress: owner }),
          `mobile says hi in ${handle}`
        )

        const channelName = mobileChannel.channelKey
        await updateTestProfile(desktop, handle, {
          signer: ownerWallet,
          ownerAddress: owner,
          displayName: 'Desktop profile',
          tag: { default: 'Member' },
        })
        const mobileProfile = await signProfile(channelName, {
          displayName: 'Mobile profile',
        })
        await mobile.updateChannelMemberProfile({
          channelName,
          signed: mobileProfile,
        })
        await waitForChannelState(
          async () =>
            (await mobile.getChannelMemberProfiles({ channelName })).some(
              member =>
                member.address === owner && member.tag?.default === 'Member'
            ),
          'desktop profile on mobile'
        )
        await waitForChannelState(
          () =>
            desktop
              .getChannelMemberProfiles(handle, { ownerAddress: owner })
              .some(
                member =>
                  member.address === mobileProfile.body.author &&
                  member.displayName === 'Mobile profile'
              ),
          'mobile profile on desktop'
        )
        assert.equal(
          (await mobile.getChannelMessages({ channelName })).length,
          2
        )
        const desktopInput = (status, sessionId, fields) =>
          presenceOptions(desktop, handle, status, {
            signer: ownerWallet,
            ownerAddress: owner,
            sessionId,
            ...fields,
          })
        const onMobile = () =>
          mobile
            .getChannelPresence({ channelName })
            .find(item => item.address === owner)
        desktop.joinChannelPresence(
          handle,
          await desktopInput('online', 'tab-a')
        )
        desktop.joinChannelPresence(
          handle,
          await desktopInput('online', 'tab-b', { displayName: 'Both tabs' })
        )
        await waitForChannelState(
          () => onMobile()?.displayName === 'Both tabs',
          'both desktop tabs'
        )
        desktop.leaveChannelPresence(
          handle,
          await desktopInput('offline', 'tab-a')
        )
        // Profile changes cannot make an offline account online. Seeing this
        // update proves that the preceding leave was processed with tab B alive.
        desktop.updateChannelPresenceProfile(
          handle,
          await desktopInput('profile', 'tab-b', { displayName: 'Tab B' })
        )
        await waitForChannelState(
          () => onMobile()?.displayName === 'Tab B',
          'surviving desktop tab'
        )
        desktop.leaveChannelPresence(
          handle,
          await desktopInput('offline', 'tab-b')
        )
        await waitForChannelState(() => !onMobile(), 'last desktop tab leaving')

        const onDesktop = () =>
          desktop
            .getChannelPresence(handle, { ownerAddress: owner })
            .find(item => item.address === defaultWallet.address.toLowerCase())
        const mobileInput = async status => ({
          channelName,
          signed: await signPresence(channelName, status, {
            sessionId: 'phone',
          }),
        })
        mobile.joinChannelPresence(await mobileInput('online'))
        await waitForChannelState(onDesktop, 'mobile session on desktop')
        mobile.leaveChannelPresence(await mobileInput('offline'))
        await waitForChannelState(() => !onDesktop(), 'mobile session leaving')
      }
    } finally {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  }
)

// A mobile core that is already running joins a channel right after a desktop
// node created it. Without the post-join re-lookups (discovery.md §4) neither
// side found the other for Hyperswarm's ten-minute re-lookup interval.
it(
  'connects a running mobile core to a desktop channel joined moments earlier',
  { timeout: 90000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-join-race-'))
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    const ownerWallet = Wallet.createRandom()
    const owner = ownerWallet.address.toLowerCase()

    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)
    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)

    await desktop.createChannel('join-race-room', 'public', {
      ownerAddress: owner,
    })
    await mobile.createChannel({ name: 'join-race-room' })
    await sendTestMessage(desktop, 'join-race-room', 'race-hello', {
      signer: ownerWallet,
      ownerAddress: owner,
    })
    await waitForMessage(
      () => mobile.getChannelMessages({ channelName: 'join-race-room' }),
      'race-hello',
      30000
    )
  }
)

// F2: a seed that goes silent mid-transfer (its process stops) is skipped
// after the stall timeout; the mobile core continues from its resume cache
// with another seed and still verifies the CID.
it(
  'mobile core refuses a file larger than its maximum file size',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'most-cross-too-large-')
    )
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []

    try {
      const seed = new MostBoxEngine({
        dataPath: path.join(directory, 'seed'),
        bootstrap,
      })
      await seed.start()
      nodes.push(seed)
      const { cid, link } = await seed.publishFile(randomBytes(4096), 'big.bin')

      const mobile = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
        maxFileSizeBytes: 1024,
      })
      await mobile.start()
      nodes.push(mobile)

      await assert.rejects(mobile.downloadLink({ link, timeout: 30000 }), {
        code: 'FILE_SIZE_ERROR',
      })
      const snapshot = mobile.getSnapshot()
      assert.equal(
        snapshot.holdings.some(holding => holding.cid === cid),
        false
      )
      assert.equal(
        snapshot.transfers.find(item => item.cid === cid)?.status,
        'failed'
      )
      const downloads = path.join(directory, 'mobile', 'downloads')
      const saved = fs.existsSync(downloads)
        ? fs.readdirSync(downloads).filter(name => !name.endsWith('.part'))
        : []
      assert.deepEqual(saved, [])
    } finally {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  }
)

it(
  'mobile core moves on from a seed that goes silent mid-download',
  { timeout: 180000 },
  async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'most-cross-stall-')
    )
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []

    try {
      const content = Buffer.alloc(64 * 1024 * 1024).map((_, i) => i % 251)
      const silent = new MostBoxEngine({
        dataPath: path.join(directory, 'silent'),
        bootstrap,
      })
      await silent.start()
      nodes.push(silent)
      const { cid, link } = await silent.publishFile(content, 'big.bin')

      const mobile = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await mobile.start()
      nodes.push(mobile)

      const download = mobile.downloadLink({ link, timeout: 90000 })
      // Stop the first seed as soon as bytes have started to arrive.
      let receivedBeforeStop = 0
      for (;;) {
        const transfer = mobile
          .getSnapshot()
          .transfers.find(item => item.cid === cid)
        if (transfer?.status !== 'running') break
        if (transfer.phase === 'downloading' && transfer.completedBytes > 0) {
          receivedBeforeStop = transfer.completedBytes
          break
        }
        await new Promise(resolve => setTimeout(resolve, 5))
      }
      assert.ok(receivedBeforeStop > 0, 'download finished before the stop')
      assert.ok(receivedBeforeStop < content.length)
      await silent.stop()

      const honest = new MostBoxEngine({
        dataPath: path.join(directory, 'honest'),
        bootstrap,
      })
      await honest.start()
      nodes.push(honest)
      await honest.publishFile(content, 'big.bin')

      const result = await download
      assert.equal(result.holding.cid, cid)
      assert.equal(result.holding.status, 'active')
      assert.ok((await readHolding(mobile, result.holding.cid)).equals(content))
      assert.ok(
        mobile
          .getSnapshot()
          .logs.some(log => /stalled .*trying another seed/.test(log.message))
      )
    } finally {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  }
)

it(
  'mobile core goes back to its only seed after the seed returns',
  { timeout: 180000 },
  async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'most-cross-stall-retry-')
    )
    const testnet = await createTestnet(3)
    const bootstrap = testnet.bootstrap
    const nodes = []
    const seedOptions = {
      dataPath: path.join(directory, 'seed'),
      bootstrap,
    }

    try {
      const content = Buffer.alloc(64 * 1024 * 1024).map((_, i) => i % 251)
      const seed = new MostBoxEngine(seedOptions)
      await seed.start()
      nodes.push(seed)
      const { cid, link } = await seed.publishFile(content, 'big.bin')

      const mobile = new MobileP2PCore({
        storagePath: path.join(directory, 'mobile'),
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      await mobile.start()
      nodes.push(mobile)

      const download = mobile.downloadLink({ link, timeout: 90000 })
      for (;;) {
        const transfer = mobile
          .getSnapshot()
          .transfers.find(item => item.cid === cid)
        if (transfer?.status !== 'running') break
        if (transfer.phase === 'downloading' && transfer.completedBytes > 0) {
          break
        }
        await new Promise(resolve => setTimeout(resolve, 5))
      }
      await seed.stop()
      // The same seed (same drive key) comes back once the download has
      // given up on it once.
      for (;;) {
        if (
          mobile
            .getSnapshot()
            .logs.some(log => /stalled .*trying another seed/.test(log.message))
        ) {
          break
        }
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      const returned = new MostBoxEngine(seedOptions)
      await returned.start()
      nodes.push(returned)

      const result = await download
      assert.equal(result.holding.cid, cid)
      assert.equal(result.holding.status, 'active')
      assert.ok((await readHolding(mobile, result.holding.cid)).equals(content))
    } finally {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    }
  }
)

// Messages replicate over the data swarm, not the chat connection. When the
// mobile core's first queries of a channel's data topic miss, it must keep
// looking it up after the chat connection exists
// (docs/protocol/v2/discovery.md §4).
it(
  'mobile core finds the data topic after a chat connection when the first lookups missed',
  { timeout: 120000 },
  async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-data-'))
    const testnet = await createTestnet(3)
    const channel = 'data-topic-mobile-room'
    const replicationTopic = channelTopics(
      resolveChannelHandle(channel).key
    ).replication
    const original = {
      announce: DHT.prototype.announce,
      lookup: DHT.prototype.lookup,
    }
    const nodes = []
    t.after(async () => {
      Object.assign(DHT.prototype, original)
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    // The desktop never finds anyone on the data topic itself; the mobile
    // core's queries of it find nobody for its first 3 seconds.
    const firstDhts = new Set()
    let joinedAt = 0
    for (const method of ['announce', 'lookup']) {
      DHT.prototype[method] = function (topic, ...rest) {
        const query = original[method].call(this, topic, ...rest)
        if (!b4a.equals(topic, replicationTopic)) return query
        if (!joinedAt) firstDhts.add(this)
        if (!firstDhts.has(this) && Date.now() - joinedAt >= 3000) return query
        return {
          get closestNodes() {
            return query.closestNodes
          },
          destroy: () => query.destroy(),
          async *[Symbol.asyncIterator]() {
            for await (const data of query) yield { ...data, peers: [] }
          },
        }
      }
    }

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap: testnet.bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    await desktop.createChannel(channel, 'public')
    await sendTestMessage(desktop, channel, 'from the desktop before join')

    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options =>
        new Hyperswarm({ ...options, bootstrap: testnet.bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)
    joinedAt = Date.now()
    await mobile.createChannel({ name: channel })

    const deadline = Date.now() + 25000
    let contents = []
    while (Date.now() < deadline) {
      contents = (
        await mobile.getChannelMessages({ channelName: channel })
      ).map(message => message.content)
      if (contents.includes('from the desktop before join')) break
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    assert.ok(
      contents.includes('from the desktop before join'),
      `mobile never received the message (${Date.now() - joinedAt} ms)`
    )
  }
)

// A phone on cellular can take longer than 30 s to find a seed behind NAT;
// the default download deadline is 60 s, the limit for the "no online seed"
// message (AGENTS.md). Here the mobile core's lookups find nobody for 32 s.
it(
  'mobile core keeps looking for a seed for 60 s by default',
  { timeout: 120000 },
  async t => {
    const blindMs = 32000
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-slow-'))
    const testnet = await createTestnet(3)
    const original = {
      announce: DHT.prototype.announce,
      lookup: DHT.prototype.lookup,
    }
    const nodes = []
    t.after(async () => {
      Object.assign(DHT.prototype, original)
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const content = Buffer.from('found after more than 30 seconds')
    const { topic } = getCidInfo((await calculateCid(content)).cid.toString())
    const desktopDhts = new Set()
    let mobileStartedAt = 0
    for (const method of ['announce', 'lookup']) {
      DHT.prototype[method] = function (...args) {
        const query = original[method].apply(this, args)
        if (!b4a.equals(args[0], topic)) return query
        if (!mobileStartedAt) desktopDhts.add(this)
        if (
          !mobileStartedAt ||
          desktopDhts.has(this) ||
          Date.now() - mobileStartedAt > blindMs
        ) {
          return query
        }
        return {
          get closestNodes() {
            return query.closestNodes
          },
          destroy: () => query.destroy(),
          async *[Symbol.asyncIterator]() {
            for await (const data of query) yield { ...data, peers: [] }
          },
        }
      }
    }

    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap: testnet.bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)
    const { cid } = await desktop.publishFile(content, 'slow.txt')
    mobileStartedAt = Date.now()
    const mobile = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options =>
        new Hyperswarm({ ...options, bootstrap: testnet.bootstrap }),
    })
    await mobile.start()
    nodes.push(mobile)
    const download = await mobile.downloadLink({
      link: `most://${cid}?filename=slow.txt`,
    })
    assert.ok(Date.now() - mobileStartedAt > blindMs)
    assert.deepEqual(await readHolding(mobile, download.holding.cid), content)
  }
)

// Swarm key pairs come from the node secret (connection.md §2): a restart
// keeps them, so peers can redial a known node and no dead announcements are
// left behind. Checked for both implementations.
it('desktop engine and mobile core keep their swarm keys across restarts', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-keys-'))
  const testnet = await createTestnet(3)
  const join = Hyperswarm.prototype.join
  let seen = new Set()
  Hyperswarm.prototype.join = function (...args) {
    seen.add(b4a.toString(this.keyPair.publicKey, 'hex'))
    return join.apply(this, args)
  }
  t.after(async () => {
    Hyperswarm.prototype.join = join
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const keysOf = async create => {
    seen = new Set()
    const node = create()
    await node.start()
    if (node instanceof MobileP2PCore) {
      await node.createChannel({ name: 'keys-room' })
    } else {
      await node.createChannel('keys-room', 'public')
    }
    await node.stop()
    return [...seen].sort()
  }
  const desktop = () =>
    new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap: testnet.bootstrap,
    })
  const mobile = () =>
    new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options =>
        new Hyperswarm({ ...options, bootstrap: testnet.bootstrap }),
    })
  for (const create of [desktop, mobile]) {
    const first = await keysOf(create)
    assert.equal(first.length, 2, 'a file and a chat swarm key')
    assert.deepEqual(await keysOf(create), first)
  }
})

// Chat first: after a restart the mobile core rejoins its held files' topics
// only once its channels have a replication peer (or after 20 s), so that
// many seeded files do not slow the channel lookups (mobile-core.mjs
// #restoreHoldingsAfterChannels).
it('mobile core resumes seeding after its channel connects', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-seed-'))
  const testnet = await createTestnet(3)
  const nodes = []
  t.after(async () => {
    await Promise.allSettled(nodes.map(node => node.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const channel = 'restore-after-chat-room'
  const createMobile = () =>
    new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options =>
        new Hyperswarm({ ...options, bootstrap: testnet.bootstrap }),
    })
  const first = createMobile()
  await first.start()
  await first.createChannel({ name: channel })
  const { holding } = await first.publishFile({
    name: 'held.txt',
    contentBase64: Buffer.from('held while chatting').toString('base64'),
  })
  await first.stop()

  const mobile = createMobile()
  const startedAt = Date.now()
  await mobile.start()
  nodes.push(mobile)
  const statusOf = () =>
    mobile.getSnapshot().holdings.find(h => h.cid === holding.cid)?.status
  // Nobody else is in the channel yet: seeding waits.
  await new Promise(resolve => setTimeout(resolve, 3000))
  assert.equal(statusOf(), 'queued', 'rejoined before the channel connected')

  const desktop = new MostBoxEngine({
    dataPath: path.join(directory, 'desktop'),
    bootstrap: testnet.bootstrap,
  })
  await desktop.start()
  nodes.push(desktop)
  await desktop.createChannel(channel, 'public')
  while (statusOf() !== 'active' && Date.now() - startedAt < 30000) {
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.equal(statusOf(), 'active')
  assert.ok(
    Date.now() - startedAt < 18000,
    `seeding resumed after ${Date.now() - startedAt} ms, not with the channel`
  )
})

// The desktop engine runs the same scenario in
// server/tests/integration/channelPeerLossRefresh.test.js.
it(
  'mobile core reconnects a channel whose inbound connections dropped',
  { timeout: 180000 },
  t =>
    runPeerLossScenario(t, (storagePath, bootstrap) => {
      const node = new MobileP2PCore({
        storagePath,
        createSwarm: options => new Hyperswarm({ ...options, bootstrap }),
      })
      return {
        node,
        join: () => node.createChannel({ name: PEER_LOSS_CHANNEL }),
        contents: async () =>
          (
            await node.getChannelMessages({ channelName: PEER_LOSS_CHANNEL })
          ).map(m => m.content),
      }
    })
)

// After a network change a phone drops the connections whose sends time out
// and looks its channels up again, instead of waiting for them to time out
// completely (mobile-core.mjs #reconnectOnNetworkChange).
it('mobile core reconnects after a network change', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-netchg-'))
  const testnet = await createTestnet(3)
  const nodes = []
  t.after(async () => {
    await Promise.allSettled(nodes.map(node => node.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const channel = 'network-change-room'
  const desktop = new MostBoxEngine({
    dataPath: path.join(directory, 'desktop'),
    bootstrap: testnet.bootstrap,
  })
  await desktop.start()
  nodes.push(desktop)
  await desktop.createChannel(channel, 'public')
  const swarms = []
  const mobile = new MobileP2PCore({
    storagePath: path.join(directory, 'mobile'),
    createSwarm: options => {
      const swarm = new Hyperswarm({ ...options, bootstrap: testnet.bootstrap })
      swarms.push(swarm)
      return swarm
    },
  })
  await mobile.start()
  nodes.push(mobile)
  await mobile.createChannel({ name: channel })
  const has = async content =>
    (await mobile.getChannelMessages({ channelName: channel })).some(
      m => m.content === content
    )
  const waitFor = async (check, ms) => {
    const deadline = Date.now() + ms
    while (!(await check()) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    return check()
  }
  await sendTestMessage(desktop, channel, 'before the change')
  assert.ok(await waitFor(() => has('before the change'), 30000))

  // The file swarm's sends stop being acknowledged (as after moving to a new
  // address): their retransmission timeouts count up. The chat swarm's are
  // healthy.
  const [fileSwarm, chatSwarm] = swarms
  const silent = [...fileSwarm.connections]
  const live = [...chatSwarm.connections]
  assert.ok(silent.length > 0 && live.length > 0)
  for (const conn of silent) {
    const start = Date.now()
    const base = conn.rawStream.rtoCount
    Object.defineProperty(conn.rawStream, 'rtoCount', {
      get: () => base + Math.floor((Date.now() - start) / 1000),
    })
  }
  for (const swarm of swarms) swarm.dht.emit('network-change', [])
  await new Promise(resolve => setTimeout(resolve, 5000))
  for (const conn of silent) assert.ok(conn.destroyed, 'silent connection kept')
  for (const conn of live) assert.ok(!conn.destroyed, 'live connection dropped')
  await sendTestMessage(desktop, channel, 'after the change')
  assert.ok(await waitFor(() => has('after the change'), 20000))
})

it('both cores count a member whose chat connection is down', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-count-'))
  const testnet = await createTestnet(3)
  const nodes = []
  t.after(async () => {
    await Promise.allSettled(nodes.map(node => node.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const channel = 'peer-count-room'
  const desktop = new MostBoxEngine({
    dataPath: path.join(directory, 'desktop'),
    bootstrap: testnet.bootstrap,
  })
  await desktop.start()
  nodes.push(desktop)
  await desktop.createChannel(channel, 'public')
  const swarms = []
  const mobile = new MobileP2PCore({
    storagePath: path.join(directory, 'mobile'),
    createSwarm: options => {
      const swarm = new Hyperswarm({ ...options, bootstrap: testnet.bootstrap })
      swarms.push(swarm)
      return swarm
    },
  })
  await mobile.start()
  nodes.push(mobile)
  await mobile.createChannel({ name: channel })
  const [fileSwarm, chatSwarm] = swarms
  const counts = async () => [
    desktop.listChannels()[0].peerCount,
    (await mobile.listChannels())[0].peerCount,
  ]
  const waitFor = async check => {
    const deadline = Date.now() + 20000
    while (!(await check())) {
      assert.ok(Date.now() < deadline, String(check))
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  await sendTestMessage(desktop, channel, 'hello')
  await waitFor(async () =>
    (await mobile.getChannelMessages({ channelName: channel })).some(
      message => message.content === 'hello'
    )
  )
  await waitFor(() => chatSwarm.connections.size > 0)
  // Connected on both swarms, each still counts the other once.
  assert.deepEqual(await counts(), [1, 1])

  // The state after a network change, before the chat swarm has reconnected.
  await chatSwarm.suspend()
  await waitFor(() => desktop.getNetworkStatus().chatPeers === 0)
  assert.equal(chatSwarm.connections.size, 0)
  assert.deepEqual(await counts(), [1, 1])

  await fileSwarm.suspend()
  await waitFor(async () => (await counts()).every(count => count === 0))
})

it('both cores count only nodes that hold a sent message', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'most-cross-sent-'))
  const testnet = await createTestnet(3)
  const nodes = []
  t.after(async () => {
    await Promise.allSettled(nodes.map(node => node.stop()))
    await testnet.destroy()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const channel = 'delivery-room'
  const ownerAddress = defaultWallet.address.toLowerCase()
  const desktop = new MostBoxEngine({
    dataPath: path.join(directory, 'desktop'),
    bootstrap: testnet.bootstrap,
  })
  await desktop.start()
  nodes.push(desktop)
  await desktop.createChannel(channel, 'public', { ownerAddress })
  const swarms = []
  const createMobile = async () => {
    swarms.length = 0
    const core = new MobileP2PCore({
      storagePath: path.join(directory, 'mobile'),
      createSwarm: options => {
        const swarm = new Hyperswarm({
          ...options,
          bootstrap: testnet.bootstrap,
        })
        swarms.push(swarm)
        return swarm
      },
    })
    await core.start()
    nodes.push(core)
    return core
  }
  const mobile = await createMobile()
  await mobile.createChannel({ name: channel })
  const waitFor = async check => {
    const deadline = Date.now() + 30000
    while (!(await check())) {
      assert.ok(Date.now() < deadline, String(check))
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  const send = async content =>
    (
      await mobile.sendChannelMessage(
        await signedInput(mobile, { channelName: channel, content })
      )
    ).clientMessageId
  const sentByMobile = (messageId, core = mobile) =>
    core.getMessageDelivery({ channelName: channel, messageId })

  // A guest: no account is registered with the core.
  const asGuest = await send('as guest')
  await waitFor(async () => (await sentByMobile(asGuest)) === 1)
  assert.equal(await sentByMobile('unknown'), null)

  await mobile.registerAccountSync({
    address: ownerAddress,
    syncKey: 'ab'.repeat(32),
  })
  await mobile.createChannel({ name: channel })
  const first = await send('first')
  await waitFor(async () => (await sentByMobile(first)) === 1)
  const [fileSwarm, chatSwarm] = swarms
  await waitFor(() => chatSwarm.connections.size > 0)

  // Online over the chat swarm only: no message gets through.
  await fileSwarm.suspend()
  await waitFor(() => desktop.getNetworkStatus().appPeers === 0)
  const second = await send('second')
  await new Promise(resolve => setTimeout(resolve, 1000))
  assert.equal((await mobile.listChannels())[0].peerCount, 1)
  assert.equal(await sentByMobile(second), 0)
  assert.equal(await sentByMobile(first), 1)

  await fileSwarm.resume()
  await waitFor(async () => (await sentByMobile(second)) === 1)
  assert.ok(
    (await desktop.getChannelMessages(channel, { ownerAddress })).some(
      message => message.clientMessageId === second
    )
  )

  // The desktop reports its own messages, and no one else's.
  const sent = await sendTestMessage(desktop, channel, 'from desktop', {
    signer: defaultWallet,
    ownerAddress,
  })
  const sentByDesktop = messageId =>
    desktop.getMessageDelivery(channel, messageId, { ownerAddress })
  await waitFor(async () => (await sentByDesktop(sent.clientMessageId)) === 1)
  assert.equal(await sentByDesktop(second), null)
  assert.equal(await sentByMobile(sent.clientMessageId), null)

  // Still delivered once the other node is gone, also after a restart.
  await desktop.stop()
  await waitFor(() => fileSwarm.connections.size === 0)
  assert.equal(await sentByMobile(second), 1)
  await mobile.stop()
  const restarted = await createMobile()
  await restarted.registerAccountSync({
    address: ownerAddress,
    syncKey: 'ab'.repeat(32),
  })
  assert.equal(await sentByMobile(second, restarted), 1)
})

it(
  'mobile core lists a folder link and downloads only the chosen files',
  { timeout: 120000 },
  async t => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'most-cross-folder-')
    )
    const testnet = await createTestnet(3)
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    const desktop = new MostBoxEngine({
      dataPath: path.join(directory, 'desktop'),
      bootstrap: testnet.bootstrap,
    })
    await desktop.start()
    nodes.push(desktop)

    const big = randomBytes(1536 * 1024)
    const contents = {
      'day1/a.txt': Buffer.from('first'),
      'day1/b.txt': Buffer.from('nobody seeds this one'),
      'day2/big.bin': big,
      'day2/other.txt': Buffer.from('not chosen'),
    }
    const files = Object.entries(contents).map(([name, content]) => ({
      path: `Trip/${name}`,
      content,
    }))
    const folder = await desktop.publishCollection(files, 'Trip', {
      seedChildFiles: false,
    })
    for (const file of files) {
      if (file.path === 'Trip/day1/b.txt') continue
      await desktop.publishFile(file.content, file.path)
    }

    const storagePath = path.join(directory, 'mobile')
    const mobileSwarms = []
    const createMobile = () =>
      new MobileP2PCore({
        storagePath,
        createSwarm: options => {
          const swarm = new Hyperswarm({
            ...options,
            bootstrap: testnet.bootstrap,
          })
          mobileSwarms.push(swarm)
          return swarm
        },
      })
    let mobile = createMobile()
    await mobile.start()
    nodes.push(mobile)

    const { files: listed } = await mobile.inspectLink({ link: folder.link })
    assert.deepEqual(
      listed.map(file => [file.path, file.size, file.localAvailable]),
      Object.entries(contents).map(([name, content]) => [
        name,
        content.byteLength,
        false,
      ])
    )
    // Looking at a folder keeps nothing and leaves its topic again, without
    // ever being announced as one of its seeds.
    assert.equal(mobile.listHoldings().length, 0)
    const mobileKey = b4a.toString(mobileSwarms[0].keyPair.publicKey, 'hex')
    assert.equal(
      (await announcedKeys(testnet, folder.cid)).has(mobileKey),
      false
    )
    // A large file has a dag-pb CID too, but is not a folder.
    const bigFile = listed.find(file => file.path === 'day2/big.bin')
    assert.deepEqual(
      await mobile.inspectLink({ link: `most://${bigFile.cid}` }),
      { files: null }
    )

    const pick = names =>
      listed
        .filter(file => names.includes(file.path))
        .map(({ path: filePath, cid }) => ({ path: filePath, cid }))
    const chosen = pick(['day1/a.txt', 'day1/b.txt', 'day2/big.bin'])
    const { transfer } = await mobile.downloadLink({
      link: folder.link,
      selectedFiles: chosen,
      timeout: 6000,
    })
    assert.equal(transfer.status, 'completed')
    assert.deepEqual(transfer.unavailablePaths, ['day1/b.txt'])
    assert.equal(mobile.getSnapshot().transfers.length, 1)
    const held = mobile.listHoldings()
    assert.deepEqual(
      held.map(holding => holding.cid).sort(),
      [...pick(['day1/a.txt', 'day2/big.bin']).map(file => file.cid)].sort()
    )
    assert.deepEqual(await readHolding(mobile, bigFile.cid), big)

    // What it holds, it announces.
    for (let tries = 0; tries < 20; tries += 1) {
      if ((await announcedKeys(testnet, bigFile.cid)).has(mobileKey)) break
      assert.ok(tries < 19, 'the downloaded file was never announced')
      await new Promise(resolve => setTimeout(resolve, 250))
    }

    // The other files can be fetched later through the same link.
    const again = await mobile.inspectLink({ link: folder.link })
    assert.deepEqual(
      again.files.filter(file => file.localAvailable).map(file => file.path),
      ['day1/a.txt', 'day2/big.bin']
    )
    await mobile.downloadLink({
      link: folder.link,
      selectedFiles: pick(['day2/other.txt']),
    })
    assert.equal(mobile.listHoldings().length, 3)

    // Cancelling stops the file being fetched and keeps the finished ones.
    const cancelled = mobile.downloadLink({
      link: folder.link,
      selectedFiles: pick(['day1/b.txt']),
    })
    const rejected = assert.rejects(cancelled, /Download cancelled/)
    await new Promise(resolve => setTimeout(resolve, 500))
    await mobile.cancelDownload({ cid: folder.cid })
    await rejected
    assert.equal(mobile.listHoldings().length, 3)

    // The choice survives a restart, so a retry asks for the same files.
    await mobile.stop()
    mobile = createMobile()
    await mobile.start()
    nodes.push(mobile)
    const restored = mobile
      .getSnapshot()
      .transfers.find(item => item.unavailablePaths)
    assert.deepEqual(restored.selectedFiles, chosen)
  }
)

it(
  'both cores share a folder under one link that the other can download',
  { timeout: 120000 },
  async t => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'most-cross-share-')
    )
    const testnet = await createTestnet(3)
    const nodes = []
    t.after(async () => {
      await Promise.allSettled(nodes.map(node => node.stop()))
      await testnet.destroy()
      fs.rmSync(directory, { recursive: true, force: true })
    })
    const start = async node => {
      await node.start()
      nodes.push(node)
      return node
    }
    const engine = name =>
      start(
        new MostBoxEngine({
          dataPath: path.join(directory, name),
          bootstrap: testnet.bootstrap,
        })
      )
    const phone = name =>
      start(
        new MobileP2PCore({
          storagePath: path.join(directory, name),
          bootstrap: testnet.bootstrap,
        })
      )

    // A folder inside another, with a subfolder, a file of several blocks and an
    // empty file.
    const contents = new Map([
      ['day 1/图.txt', Buffer.from('first')],
      ['big.bin', randomBytes(2500 * 1024)],
      ['empty.txt', Buffer.alloc(0)],
    ])
    const mobile = await phone('mobile')
    const desktop = await engine('desktop')
    for (const [name, content] of contents) {
      const fileName = `Work/Trip/${name}`
      const filePath = path.join(directory, 'source')
      fs.writeFileSync(filePath, content)
      await mobile.publishFile({ name: fileName, filePath })
      await desktop.publishFile(content, fileName)
    }
    const shared = await mobile.shareFolder({ path: 'Work/Trip' })
    const fromDesktop = await desktop.shareFolder('Work/Trip')
    assert.equal(shared.cid, fromDesktop.cid)
    assert.equal(shared.link, fromDesktop.link)
    await desktop.stop()

    // Only the phone is left. Files land where they were in the folder.
    const names = [...contents.keys()].map(name => `Work/Trip/${name}`).sort()
    const receiver = await engine('receiver')
    await receiver.downloadFile(shared.link)
    assert.deepEqual(
      receiver
        .listPublishedFiles()
        .filter(file => file.kind !== 'collection')
        .map(file => file.fileName)
        .sort(),
      names
    )
    // And from a desktop that downloaded it, once the phone is gone as well.
    await mobile.stop()
    const second = await phone('second')
    const { files } = await second.inspectLink({ link: shared.link })
    await second.downloadLink({ link: shared.link, selectedFiles: files })
    assert.deepEqual(
      second
        .listHoldings()
        .map(holding => holding.fileName)
        .sort(),
      names
    )
  }
)
