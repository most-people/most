/* global BareKit, Bare */

import './text-encoding-shim.mjs'
import { COMMANDS, EVENTS } from '../rpc-commands.mjs'
import sodium from 'sodium-native'
import b4a from 'b4a'
import {
  createEvent,
  createJsonLineParser,
  createRandomChannelId,
  encodeEvent,
} from './protocol.mjs'
import { MobileP2PCore } from './mobile-core.mjs'
import { benchmarkNativeScrypt, deriveChatSeed } from './scrypt-native.mjs'

const { IPC } = BareKit

let core = null

function getInitialStoragePath() {
  return Bare.argv[2] || ''
}

function send(type, payload = {}, requestId = '') {
  IPC.write(encodeEvent(createEvent(type, payload, requestId)))
}

function getCore(storagePath = '', bootstrap = [], relayPublicKey = '') {
  if (!core) {
    core = new MobileP2PCore({
      storagePath: storagePath || getInitialStoragePath(),
      send: (type, payload) => send(type, payload),
      bootstrap,
      relayThrough: /^[0-9a-f]{64}$/i.test(relayPublicKey)
        ? b4a.from(relayPublicKey, 'hex')
        : null,
    })
  }
  return core
}

function commandId(command) {
  return command?.id || command?.requestId || ''
}

async function handleCommand(command) {
  const requestId = commandId(command)
  const payload = command?.payload || {}

  try {
    if (command.type === COMMANDS.NODE_START) {
      const storagePath =
        typeof payload.storagePath === 'string' ? payload.storagePath : ''
      const bootstrap = Array.isArray(payload.bootstrap)
        ? payload.bootstrap.filter(item => typeof item === 'string')
        : []
      const relayPublicKey =
        typeof payload.relayPublicKey === 'string' ? payload.relayPublicKey : ''
      const snapshot = await getCore(
        storagePath,
        bootstrap,
        relayPublicKey
      ).start()
      send(EVENTS.NODE_READY, snapshot, requestId)
      return
    }

    if (command.type === COMMANDS.NODE_STOP) {
      await getCore().stop()
      send(EVENTS.SNAPSHOT, getCore().getSnapshot(), requestId)
      return
    }

    // v2 chat identity seed with native scrypt (signatures.md §7); the
    // password only passes through and is not stored.
    if (command.type === COMMANDS.IDENTITY_DERIVE) {
      const seed = await deriveChatSeed(payload.username, payload.password)
      send(
        EVENTS.IDENTITY_DERIVED,
        { chatSeed: `0x${b4a.toString(seed, 'hex')}` },
        requestId
      )
      return
    }

    // Dev only: native scrypt timing for docs/protocol/v2/signatures.md §7.2.
    if (command.type === COMMANDS.DEV_SCRYPT_BENCHMARK) {
      const runs = await benchmarkNativeScrypt()
      send(EVENTS.DEV_SCRYPT_BENCHMARK_RESULT, { runs }, requestId)
      return
    }

    if (command.type === COMMANDS.P2P_PING_START) {
      const ping = await getCore().startP2PPing(payload)
      send(
        EVENTS.P2P_PING_STATUS,
        { ping, snapshot: getCore().getSnapshot() },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.P2P_PING_CANCEL) {
      const ping = getCore().cancelP2PPing(payload)
      send(
        EVENTS.P2P_PING_STATUS,
        { ping, snapshot: getCore().getSnapshot() },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.P2P_PING_STATUS) {
      const ping = getCore().getP2PPing(payload)
      send(
        EVENTS.P2P_PING_STATUS,
        { ping, snapshot: getCore().getSnapshot() },
        requestId
      )
      return
    }

    // Device pairing (docs/protocol/v2/connection.md §5).
    const pairCommands = {
      [COMMANDS.PAIR_START]: () => getCore().startPairing(payload),
      [COMMANDS.PAIR_CANCEL]: () => getCore().cancelPairing(),
      [COMMANDS.PAIR_UNPAIR]: () => getCore().unpairDevice(payload),
      [COMMANDS.PAIR_PING]: async () => ({
        rttMs: await getCore().pingPairedDevice(payload),
      }),
      [COMMANDS.PAIR_OFFER_SEND]: () => getCore().sendPairOffer(payload),
      [COMMANDS.PAIR_OFFER_DISMISS]: () => getCore().dismissPairOffer(payload),
    }
    if (Object.hasOwn(pairCommands, command.type)) {
      const result = (await pairCommands[command.type]()) ?? null
      send(
        EVENTS.PAIR_RESULT,
        { result, snapshot: getCore().getSnapshot() },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.FILE_LIST_HOLDINGS) {
      send(
        EVENTS.SNAPSHOT,
        {
          ...getCore().getSnapshot(),
          holdings: getCore().listHoldings(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.FILE_PUBLISH) {
      const result = await getCore().publishFile(payload, requestId)
      send(EVENTS.PUBLISH_SUCCESS, result, requestId)
      return
    }

    if (command.type === COMMANDS.FILE_DOWNLOAD) {
      const result = await getCore().downloadLink(payload, requestId)
      send(EVENTS.DOWNLOAD_SUCCESS, result, requestId)
      return
    }

    if (command.type === COMMANDS.FILE_CANCEL_DOWNLOAD) {
      const result = await getCore().cancelDownload(payload)
      send(EVENTS.DOWNLOAD_CANCELLED, result, requestId)
      return
    }

    if (command.type === COMMANDS.FILE_EXPORT) {
      const result = await getCore().exportHolding(payload, requestId)
      send(EVENTS.FILE_EXPORT_SUCCESS, result, requestId)
      return
    }

    if (command.type === COMMANDS.FILE_DELETE_HOLDING) {
      const result = await getCore().deleteHolding(payload, requestId)
      send(EVENTS.FILE_DELETE_HOLDING_SUCCESS, result, requestId)
      return
    }

    if (command.type === COMMANDS.CHANNEL_CREATE) {
      const channel = await getCore().createChannel(payload)
      send(
        EVENTS.CHANNEL_JOINED,
        {
          channel,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_ID_CREATE) {
      send(
        EVENTS.CHANNEL_ID_CREATED,
        { channelId: createRandomChannelId(sodium.randombytes_buf) },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_LIST) {
      send(
        EVENTS.CHANNEL_STATUS,
        {
          channels: getCore().listChannels(),
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_MESSAGES) {
      const messages = await getCore().getChannelMessages(payload)
      send(
        EVENTS.CHANNEL_STATUS,
        {
          messages,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_MEMBER_PROFILES) {
      const members = await getCore().getChannelMemberProfiles(payload)
      send(EVENTS.CHANNEL_STATUS, { members }, requestId)
      return
    }
    if (command.type === COMMANDS.CHANNEL_MEMBER_PROFILE_SET) {
      await getCore().updateChannelMemberProfile(payload)
      send(EVENTS.CHANNEL_UPDATED, {}, requestId)
      return
    }

    if (command.type === COMMANDS.CHANNEL_SEND) {
      const message = await getCore().sendChannelMessage(payload)
      send(
        EVENTS.CHANNEL_MESSAGE,
        {
          channel: payload.channelName,
          message,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_LEAVE) {
      const result = await getCore().leaveChannel(payload)
      send(EVENTS.CHANNEL_LEFT, result, requestId)
      return
    }

    if (command.type === COMMANDS.ACCOUNT_SYNC_REGISTER) {
      const status = await getCore().registerAccountSync(payload)
      send(EVENTS.ACCOUNT_SYNC_STATE, { status }, requestId)
      return
    }

    if (command.type === COMMANDS.ACCOUNT_SYNC_UNREGISTER) {
      const status = await getCore().unregisterAccountSync(payload)
      send(EVENTS.ACCOUNT_SYNC_STATE, { status }, requestId)
      return
    }

    if (command.type === COMMANDS.ACCOUNT_SYNC_STATUS) {
      const status = getCore().getAccountSyncStatus(payload)
      send(EVENTS.ACCOUNT_SYNC_STATE, { status }, requestId)
      return
    }

    if (command.type === COMMANDS.CHANNEL_REMARK_SET) {
      const channel = await getCore().setChannelRemark(payload)
      send(
        EVENTS.CHANNEL_UPDATED,
        {
          channel,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_PIN_SET) {
      const channel = await getCore().setChannelPinned(payload)
      send(
        EVENTS.CHANNEL_UPDATED,
        {
          channel,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_PRESENCE_GET) {
      const presences = getCore().getChannelPresence(payload)
      send(
        EVENTS.CHANNEL_PRESENCE,
        {
          presences,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_PRESENCE_JOIN) {
      const presences = getCore().joinChannelPresence(payload)
      send(
        EVENTS.CHANNEL_PRESENCE,
        {
          presences,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_PRESENCE_HEARTBEAT) {
      const presences = getCore().heartbeatChannelPresence(payload)
      send(
        EVENTS.CHANNEL_PRESENCE,
        {
          presences,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.CHANNEL_PRESENCE_LEAVE) {
      const presences = getCore().leaveChannelPresence(payload)
      send(
        EVENTS.CHANNEL_PRESENCE,
        {
          presences,
          snapshot: getCore().getSnapshot(),
        },
        requestId
      )
      return
    }

    if (command.type === COMMANDS.LOG_LIST) {
      send(EVENTS.SNAPSHOT, getCore().getSnapshot(), requestId)
      return
    }

    send(
      EVENTS.ERROR,
      { message: `Unsupported command: ${command.type}` },
      requestId
    )
  } catch (error) {
    send(
      EVENTS.ERROR,
      {
        message: error instanceof Error ? error.message : 'Command failed',
        code: error?.code || 'UNKNOWN',
        command: command.type,
      },
      requestId
    )
  }
}

const parseCommandData = createJsonLineParser(
  command => {
    handleCommand(command).catch(error => {
      send(EVENTS.ERROR, {
        message: error instanceof Error ? error.message : 'Command failed',
      })
    })
  },
  error => {
    send(EVENTS.ERROR, {
      message: error?.message || 'Invalid command payload',
    })
  }
)

IPC.on('data', parseCommandData)

send(EVENTS.SNAPSHOT, {
  node: {
    status: 'idle',
    peerCount: 0,
    storagePath: getInitialStoragePath(),
    error: '',
  },
  holdings: [],
  transfers: [],
  channels: [],
  channelMessages: {},
  channelPresence: {},
  p2pPing: null,
  logs: [],
})
