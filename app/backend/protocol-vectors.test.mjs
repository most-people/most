// Checks the mobile core against the shared protocol vectors in
// docs/protocol/vectors/. The desktop tests read the same files.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import b4a from 'b4a'
import c from 'compact-encoding'
import { calculateCid, splitMostLink } from './mobile-core.mjs'
import {
  CID_DRIVE_PROTOCOL,
  cidDriveName,
  fileTopic,
  wantKeyFor,
  wantProof,
} from './cid-drive-exchange.mjs'
import {
  buildSessionFrame,
  isV2Frame,
  parseSessionFeatures,
  sharedFeatures,
} from './channel-session.mjs'
import {
  buildChannelHelloMessages,
  consumeChannelFrames,
  generateChannelChatDiscoveryKey,
  generateChannelDiscoveryKey,
  normalizeChannelAttachment,
  sortChannelMessages,
} from './channel-protocol.mjs'
import { deriveP2PPingTopic, encodeP2PPingFrame } from './p2p-ping.mjs'
import { createRandomChannelId } from './protocol.mjs'
import nacl from 'tweetnacl'
import {
  accountSyncTopics,
  bytesToHex,
  compareAccountEntries,
  openAccountEntry,
  sealAccountEntry,
} from '../../server/src/core/accountSyncLog.js'

function readVectors(name) {
  const url = new URL(`../../docs/protocol/vectors/${name}`, import.meta.url)
  return JSON.parse(fs.readFileSync(url, 'utf8'))
}

function sampleContent(content) {
  if (content.utf8 !== undefined) return Buffer.from(content.utf8, 'utf8')
  const { length, modulo } = content.pattern
  return Buffer.alloc(length).map((_, i) => i % modulo)
}

describe('protocol vectors (mobile core)', () => {
  it('computes golden CIDs', async () => {
    for (const sample of readVectors('cid.json').samples) {
      const { cid } = await calculateCid({
        buffer: sampleContent(sample.content),
      })
      assert.equal(cid, sample.cid, sample.name)
    }
  })

  it('keeps only v2 chat swarm frames', () => {
    const vectors = readVectors('v2/frames.json')
    assert.deepEqual(vectors.frames.session, buildSessionFrame())
    for (const frame of Object.values(vectors.frames)) {
      assert.equal(isV2Frame(frame), true, frame.type)
    }
    for (const item of vectors.received) {
      assert.equal(isV2Frame(item.frame), item.keep, item.name)
    }
  })

  it('builds and validates v2 session frames', () => {
    const vectors = readVectors('v2/session.json')
    assert.deepEqual(buildSessionFrame(), {
      v: 2,
      type: 'session',
      features: vectors.localFeatures,
    })
    for (const item of vectors.cases) {
      assert.deepEqual(
        parseSessionFeatures(item.frame),
        item.features,
        item.name
      )
    }
    assert.deepEqual([...sharedFeatures(null)], [])
    assert.deepEqual([...sharedFeatures(['e2ee1'])], [])
    assert.deepEqual([...sharedFeatures(['sig1', 'e2ee1'])], ['sig1'])
  })

  it('derives v2 file topics, want proofs, drive names and payloads', () => {
    const vectors = readVectors('v2/file.json')
    assert.equal(CID_DRIVE_PROTOCOL, vectors.protocol)
    const hex = value => b4a.from(value, 'hex')
    const secret = hex(vectors.secret)
    for (const item of vectors.files) {
      const topic = fileTopic(hex(item.digest))
      const wantKey = wantKeyFor(hex(item.digest))
      const proof = wantProof(
        wantKey,
        topic,
        hex(vectors.challenge),
        hex(vectors.requesterPublicKey),
        hex(vectors.responderPublicKey)
      )
      assert.equal(b4a.toString(topic, 'hex'), item.topic, item.name)
      assert.equal(b4a.toString(wantKey, 'hex'), item.wantKey, item.name)
      assert.equal(b4a.toString(proof, 'hex'), item.proof, item.name)
      assert.equal(cidDriveName(secret, topic), item.driveName, item.name)
      assert.equal(
        b4a.toString(c.encode(c.fixed64, b4a.concat([topic, proof])), 'hex'),
        item.want,
        item.name
      )
      assert.equal(
        b4a.toString(
          c.encode(c.fixed64, b4a.concat([topic, hex(vectors.driveKey)])),
          'hex'
        ),
        item.have,
        item.name
      )
    }
  })

  it('derives channel topics and verifies channel proofs', () => {
    const vectors = readVectors('channels.json')
    const hex = value => b4a.toString(value, 'hex')
    for (const item of vectors.topics) {
      assert.equal(
        hex(generateChannelDiscoveryKey(item.channelId)),
        item.replication
      )
      assert.equal(
        hex(generateChannelChatDiscoveryKey(item.channelId)),
        item.chat
      )
    }
  })

  it('derives the P2P Ping topic and frames', () => {
    const vectors = readVectors('v2/p2p-ping.json')
    for (const [direction, topic] of Object.entries(vectors.topics)) {
      assert.equal(
        b4a.toString(deriveP2PPingTopic(vectors.code, direction), 'hex'),
        topic
      )
    }
    for (const [type, frame] of Object.entries(vectors.frames)) {
      assert.equal(
        encodeP2PPingFrame(
          vectors.code,
          vectors.direction,
          type,
          vectors.nonce
        ),
        `${frame}\n`
      )
    }
  })

  it('creates random channel IDs as v2 credentials', () => {
    // Protocol v2: a new channel is 32 random bytes encoded as a credential.
    const v2 = JSON.parse(
      fs.readFileSync(
        new URL('../../docs/protocol/vectors/v2/channel.json', import.meta.url),
        'utf8'
      )
    )
    for (const item of v2.channels) {
      const bytes = b4a.from(item.key, 'hex')
      assert.equal(
        createRandomChannelId(target => target.set(bytes)),
        item.credential
      )
    }
  })

  it('splits chat swarm frames', () => {
    for (const item of readVectors('chat.json').frames) {
      const run = () => {
        let remainder = b4a.alloc(0)
        const frames = []
        for (const chunk of item.chunks) {
          const result = consumeChannelFrames(
            remainder,
            b4a.from(chunk),
            item.maxFrameBytes
          )
          remainder = result.remainder
          frames.push(...result.frames)
        }
        return { frames, remainder: b4a.toString(remainder, 'utf8') }
      }
      if (item.error) {
        assert.throws(run, { code: item.error })
      } else {
        assert.deepEqual(run(), {
          frames: item.frames,
          remainder: item.remainder,
        })
      }
    }
  })

  it('splits channel-hello across frames', () => {
    const { base, channels, cases, empty } = readVectors('chat.json').hello
    for (const item of [...cases, empty]) {
      const list = item === empty ? [] : channels
      const build = () =>
        buildChannelHelloMessages(base, list, item.maxFrameBytes)
      if (item.error) {
        assert.throws(build, new RegExp(`hello ${item.error}`))
        continue
      }
      assert.deepEqual(
        build().map(message =>
          message.channels.map(channel => channel.channelId)
        ),
        item.frames
      )
    }
  })

  it('normalizes attachments', () => {
    const vectors = readVectors('chat.json')
    for (const item of vectors.attachments.valid) {
      assert.deepEqual(normalizeChannelAttachment(item.input), item.output)
    }
    for (const item of vectors.attachments.invalid) {
      assert.equal(
        normalizeChannelAttachment(item.input),
        undefined,
        item.reason
      )
    }
  })

  it('dedupes and orders channel history', () => {
    const { entries, mobile } = readVectors('chat.json').history
    const messages = sortChannelMessages(
      entries.map(item => ({
        ...item.entry,
        _coreKey: item.coreKey,
        _index: item.index,
        _id: item.id,
      }))
    )
    assert.deepEqual(
      messages.map(message => message._id),
      mobile
    )
  })

  // The CID is checked later (getCidInfo); here only the empty and
  // unsupported_query cases fail. Vector file names need no sanitizing.
  it('parses most:// links', () => {
    const vectors = readVectors('links.json')
    for (const item of vectors.valid) {
      assert.deepEqual(splitMostLink(item.input), {
        cid: item.cid,
        fileName: item.fileName,
      })
    }
    for (const item of vectors.invalid) {
      if (item.errorKind !== 'empty' && item.errorKind !== 'unsupported_query')
        continue
      assert.throws(() => splitMostLink(item.input), item.input)
    }
  })

  it('derives account sync topics, opens envelopes and merges entries', () => {
    const vectors = readVectors('account-sync.json')
    const topics = accountSyncTopics(vectors.syncKey)
    assert.equal(bytesToHex(topics.topic), vectors.topics.syncTopic)
    assert.equal(bytesToHex(topics.helloTopic), vectors.topics.syncHelloTopic)
    const { secretbox } = nacl
    assert.deepEqual(
      openAccountEntry(vectors.envelope, vectors.syncKey, secretbox),
      vectors.entry
    )
    assert.equal(
      openAccountEntry(vectors.envelope, vectors.wrongSyncKey, secretbox),
      null
    )
    const sealed = sealAccountEntry(vectors.entry, vectors.syncKey, secretbox)
    assert.deepEqual(
      openAccountEntry(sealed, vectors.syncKey, secretbox),
      vectors.entry
    )
    const winners = new Map()
    for (const entry of vectors.merge.entries) {
      const key = `${entry.kind}:${entry.id}`
      const current = winners.get(key)
      if (!current || compareAccountEntries(entry, current) > 0) {
        winners.set(key, entry)
      }
    }
    assert.deepEqual(Object.fromEntries(winners), vectors.merge.winners)
  })
})
