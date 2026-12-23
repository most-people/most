// Per-connection channel authorization on the chat swarm
// (docs/protocol/v2/chat.md): each side proves it knows a channel's key for
// the topics they share, and only proven channels get hello, presence and
// voice frames.
import b4a from 'b4a'
import { MAX_CHANNEL_FRAME_BYTES } from '../core/channelFrames.js'
import {
  MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME,
  buildChannelHelloMessages,
  chunkChannelScopeTopics,
  createChannelProofChallenge,
  normalizeChannelProofChallenge,
  normalizeChannelScopeTopics,
} from '../core/channelHello.js'
import {
  normalizeChannelId,
  normalizeChannelKey,
  uniqueStrings,
} from '../core/channelIdentity.js'
import {
  createChannelProof,
  verifyChannelProof,
} from '../core/channelKeysV2.js'
import { getChannelMemberAddresses } from '../core/channelMembers.js'
import { parseSessionFeatures, sharedFeatures } from '../core/channelSession.js'

export class ChannelStreamAuth {
  #host
  #streams = new Map()
  #topicMap = null
  #topicMapVersion = 0

  /**
   * @param {object} host what the engine provides: getChannels,
   *   chatDiscoveryChannelKeys, chatDiscoveryKey, channelSecretKey,
   *   localPublicKey, localCoreKey, nodeId, localPresenceFrames and
   *   onStreamRemoved.
   */
  constructor(host) {
    this.#host = host
  }

  register(stream, info) {
    this.#streams.set(stream, {
      info,
      remoteClaimedTopics: new Set(),
      authorizedTopics: new Set(),
      authorizedChannelIds: null,
      authorizedChannelIdsVersion: -1,
      proofSentTopics: new Set(),
      localChallenge: '',
      remoteChallenge: '',
      sessionReceived: false,
      features: new Set(),
    })
  }

  clear() {
    for (const stream of [...this.#streams.keys()]) {
      this.remove(stream)
    }
  }

  #addTopicMapping(topicMap, topic, channelIdInput) {
    const channelId = normalizeChannelId(channelIdInput)
    const [topicHex] = normalizeChannelScopeTopics([b4a.toString(topic, 'hex')])
    if (!channelId || !topicHex) return
    const channelIds = topicMap.get(topicHex) || new Set()
    channelIds.add(channelId)
    topicMap.set(topicHex, channelIds)
  }

  invalidateTopicMap() {
    this.#topicMap = null
    this.#topicMapVersion += 1
  }

  getTopicMap() {
    if (this.#topicMap) return this.#topicMap

    const topicMap = new Map()
    const channelsByKey = new Map(
      this.#host.getChannels().map(channel => [channel.channelKey, channel])
    )
    for (const channelKey of this.#host.chatDiscoveryChannelKeys()) {
      const channel = channelsByKey.get(channelKey)
      if (!channel) continue
      this.#addTopicMapping(
        topicMap,
        this.#host.chatDiscoveryKey(channelKey),
        channel.channelKey
      )
    }
    this.#topicMap = topicMap
    return topicMap
  }

  #getVerifiedTopics(stream) {
    const record = this.#streams.get(stream)
    const topicMap = this.getTopicMap()
    let topics = []
    try {
      topics = Array.isArray(record?.info?.topics) ? record.info.topics : []
    } catch {}
    return normalizeChannelScopeTopics(
      topics.map(topic =>
        typeof topic === 'string' ? topic : b4a.toString(topic, 'hex')
      )
    ).filter(topicHex => topicMap.has(topicHex))
  }

  getAuthorizedChannelIds(stream) {
    const record = this.#streams.get(stream)
    if (!record) return new Set()
    if (
      record.authorizedChannelIds &&
      record.authorizedChannelIdsVersion === this.#topicMapVersion
    ) {
      return record.authorizedChannelIds
    }

    const topicMap = this.getTopicMap()
    const channelIds = new Set()
    for (const topicHex of record.authorizedTopics) {
      for (const channelId of topicMap.get(topicHex) || []) {
        channelIds.add(channelId)
      }
    }
    // Derived only from verified proofs; callers treat this Set as read-only.
    record.authorizedChannelIds = channelIds
    record.authorizedChannelIdsVersion = this.#topicMapVersion
    return channelIds
  }

  #getProofPublicKeys(stream) {
    const record = this.#streams.get(stream)
    return {
      localPublicKey: this.#host.localPublicKey(),
      remotePublicKey: stream?.remotePublicKey || record?.info?.publicKey,
    }
  }

  #sendProofChallenge(stream) {
    const record = this.#streams.get(stream)
    if (!record) return false
    if (record.localChallenge) return true
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.remove(stream)
      return false
    }

    try {
      record.localChallenge = createChannelProofChallenge()
      stream.write(
        `${JSON.stringify({
          v: 2,
          type: 'channel-challenge',
          challenge: record.localChallenge,
        })}\n`
      )
      return true
    } catch {
      this.remove(stream)
      return false
    }
  }

  #sendAvailableProofs(stream) {
    const record = this.#streams.get(stream)
    if (!record?.remoteChallenge) return true
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.remove(stream)
      return false
    }

    const topicMap = this.getTopicMap()
    const topics = new Set([
      ...this.#getVerifiedTopics(stream),
      ...record.remoteClaimedTopics,
    ])
    const { localPublicKey, remotePublicKey } = this.#getProofPublicKeys(stream)
    const proofs = []
    for (const topic of topics) {
      if (record.proofSentTopics.has(topic)) continue
      const channelKey = topicMap.get(topic)?.values().next().value
      const key = channelKey ? this.#host.channelSecretKey(channelKey) : null
      if (!key) continue
      const proofBytes = createChannelProof({
        key,
        topic,
        challenge: record.remoteChallenge,
        proverPublicKey: localPublicKey,
        verifierPublicKey: remotePublicKey,
      })
      if (!proofBytes) continue
      const proof = b4a.toString(proofBytes, 'hex')
      record.proofSentTopics.add(topic)
      proofs.push({ topic, proof })
    }

    try {
      for (
        let index = 0;
        index < proofs.length;
        index += MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
      ) {
        stream.write(
          `${JSON.stringify({
            v: 2,
            type: 'channel-proof',
            challenge: record.remoteChallenge,
            proofs: proofs.slice(
              index,
              index + MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
            ),
          })}\n`
        )
      }
      return true
    } catch {
      this.remove(stream)
      return false
    }
  }

  isChannelAllowed(stream, channelKey) {
    return this.getAuthorizedChannelIds(stream).has(
      normalizeChannelKey(channelKey)
    )
  }

  #buildHelloMessages(stream) {
    const authorized = this.getAuthorizedChannelIds(stream)
    const selectedChannels = this.#host
      .getChannels()
      .filter(channel => authorized.has(channel.channelKey))
    // On the wire a channel is identified only by its public ID.
    const channels = selectedChannels.map(channel => ({
      channelId: channel.channelKey,
      createdAt: channel.createdAt,
      lastMessageAt: channel.lastMessageAt || '',
      memberAddresses: getChannelMemberAddresses(channel),
      writerCoreKeys: uniqueStrings([
        ...(channel.writerCoreKeys || []),
        this.#host.localCoreKey(channel.channelKey),
      ]),
    }))
    return buildChannelHelloMessages(
      {
        v: 2,
        type: 'channel-hello',
        peerId: this.#host.nodeId(),
        authorName: this.#host.nodeId().slice(0, 4),
      },
      channels,
      MAX_CHANNEL_FRAME_BYTES
    )
  }

  // Only the first session frame counts; an invalid one lists no features.
  // Signatures (sig1) never depend on this: they are always sent and required.
  processSessionFrame(stream, message) {
    const record = this.#streams.get(stream)
    if (!record || record.sessionReceived) return
    record.sessionReceived = true
    record.features = sharedFeatures(parseSessionFeatures(message))
  }

  remove(stream) {
    this.#host.onStreamRemoved(stream)
    this.#streams.delete(stream)
  }

  #sendScopes(stream) {
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.remove(stream)
      return false
    }
    try {
      for (const topics of chunkChannelScopeTopics(
        this.#getVerifiedTopics(stream)
      )) {
        stream.write(
          `${JSON.stringify({ v: 2, type: 'channel-scope', topics })}\n`
        )
      }
      return true
    } catch {
      this.remove(stream)
      return false
    }
  }

  sendHello(stream, options = {}) {
    if (!stream || stream.destroyed || stream.writableEnded) {
      this.remove(stream)
      return false
    }
    if (options.sendScope !== false) {
      if (!this.#sendProofChallenge(stream)) return false
      if (!this.#sendScopes(stream)) return false
      if (!this.#sendAvailableProofs(stream)) return false
    }
    if (this.getAuthorizedChannelIds(stream).size === 0) return true
    try {
      for (const message of this.#buildHelloMessages(stream)) {
        stream.write(`${JSON.stringify(message)}\n`)
      }
      return true
    } catch {
      this.remove(stream)
      return false
    }
  }

  broadcastHello() {
    for (const stream of [...this.#streams.keys()]) {
      this.sendHello(stream)
    }
  }

  #sendPresence(stream, event) {
    if (!stream || stream.destroyed || stream.writableEnded || !event) {
      this.remove(stream)
      return false
    }
    if (!this.isChannelAllowed(stream, event.body.channelId)) return true
    try {
      stream.write(`${JSON.stringify(event)}\n`)
      return true
    } catch {
      this.remove(stream)
      return false
    }
  }

  sendCurrentPresence(stream) {
    for (const event of this.#host.localPresenceFrames()) {
      this.#sendPresence(stream, event)
    }
  }

  broadcastPresence(event) {
    for (const stream of [...this.#streams.keys()]) {
      this.#sendPresence(stream, event)
    }
  }

  sendVoice(stream, event) {
    if (!stream || stream.destroyed || stream.writableEnded || !event) {
      this.remove(stream)
      return false
    }
    const channelKey = event.body.channelId
    if (!this.isChannelAllowed(stream, channelKey)) return true
    try {
      stream.write(JSON.stringify(event) + '\n')
      return true
    } catch {
      this.remove(stream)
      return false
    }
  }

  broadcastVoice(event) {
    for (const stream of [...this.#streams.keys()]) {
      this.sendVoice(stream, event)
    }
  }

  processScopeMessage(stream, msg) {
    if (msg.type !== 'channel-scope') return false
    if (
      !Array.isArray(msg.topics) ||
      msg.topics.length > MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
    ) {
      throw new RangeError('Invalid channel scope frame')
    }

    const record = this.#streams.get(stream)
    if (!record) return true
    const topicMap = this.getTopicMap()
    for (const topicHex of normalizeChannelScopeTopics(msg.topics)) {
      if (!topicMap.has(topicHex)) continue
      record.remoteClaimedTopics.add(topicHex)
    }
    this.#sendAvailableProofs(stream)
    return true
  }

  processProofChallengeMessage(stream, msg) {
    if (msg.type !== 'channel-challenge') return false
    const record = this.#streams.get(stream)
    if (!record) return true

    const challenge = normalizeChannelProofChallenge(msg.challenge)
    if (!challenge) return true
    if (record.remoteChallenge && record.remoteChallenge !== challenge) {
      return true
    }
    record.remoteChallenge = challenge
    this.#sendAvailableProofs(stream)
    return true
  }

  processProofMessage(stream, msg) {
    if (msg.type !== 'channel-proof') return false
    const record = this.#streams.get(stream)
    if (
      !record ||
      normalizeChannelProofChallenge(msg.challenge) !== record.localChallenge ||
      !Array.isArray(msg.proofs) ||
      msg.proofs.length > MAX_CHANNEL_SCOPE_TOPICS_PER_FRAME
    ) {
      return true
    }

    const topicMap = this.getTopicMap()
    const expectedTopics = new Set([
      ...this.#getVerifiedTopics(stream),
      ...record.remoteClaimedTopics,
    ])
    const { localPublicKey, remotePublicKey } = this.#getProofPublicKeys(stream)
    let changed = false
    for (const item of msg.proofs) {
      const [topic] = normalizeChannelScopeTopics([item?.topic])
      if (
        !topic ||
        !expectedTopics.has(topic) ||
        record.authorizedTopics.has(topic)
      ) {
        continue
      }
      const channelKeys = topicMap.get(topic) || []
      const valid = [...channelKeys].some(channelKey => {
        const key = this.#host.channelSecretKey(channelKey)
        return (
          key &&
          verifyChannelProof(
            {
              key,
              topic,
              challenge: record.localChallenge,
              proverPublicKey: remotePublicKey,
              verifierPublicKey: localPublicKey,
            },
            String(item?.proof || '')
          )
        )
      })
      if (!valid) continue
      record.authorizedTopics.add(topic)
      changed = true
    }

    if (changed) {
      record.authorizedChannelIds = null
      this.sendHello(stream, { sendScope: false })
      this.sendCurrentPresence(stream)
    }
    return true
  }
}
