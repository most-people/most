// One chat node for scripts/chat-chaos-net.js, run as its own process so the
// parent can kill -9 it. argv: <desktop|mobile> <dataPath> <bootstrap JSON>
// <channel>. Commands arrive over IPC: {id, cmd: 'send', signed} and
// {id, cmd: 'ids'}; replies are {id, ok, result | error}.
import { MostBoxEngine } from '../server/src/index.js'
import { MobileP2PCore } from '../app/backend/mobile-core.mjs'

const [kind, dataPath, bootstrapJson, channel] = process.argv.slice(2)
const bootstrap = JSON.parse(bootstrapJson)
const HISTORY_LIMIT = 100000

let node
if (kind === 'mobile') {
  node = new MobileP2PCore({ storagePath: dataPath, bootstrap })
  await node.start()
  await node.createChannel({ name: channel, type: 'public' })
} else {
  node = new MostBoxEngine({ dataPath, bootstrap })
  await node.start()
  await node.createChannel(channel, 'public')
}

const handlers = {
  async send({ signed }) {
    if (kind === 'mobile') {
      await node.sendChannelMessage({ channelName: channel, signed })
    } else {
      await node.sendMessage(channel, signed)
    }
    return true
  },
  async ids() {
    const messages =
      kind === 'mobile'
        ? await node.getChannelMessages({
            channelName: channel,
            limit: HISTORY_LIMIT,
          })
        : await node.getChannelMessages(channel, { limit: HISTORY_LIMIT })
    return messages.map(message => message.clientMessageId).filter(Boolean)
  },
  async stop() {
    await node.stop()
    return true
  },
}

process.on('message', async ({ id, cmd, ...input }) => {
  try {
    const result = await handlers[cmd](input)
    process.send({ id, ok: true, result })
    if (cmd === 'stop') process.exit(0)
  } catch (error) {
    process.send({ id, ok: false, error: error.message })
  }
})
process.send({ ready: true })
