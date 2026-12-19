// A channel that loses its peers looks its topics up again; see
// ../helpers/peerLossScenario.js. The mobile core runs the same scenario in
// scripts/cross-core.test.js.
import { it } from 'node:test'
import { MostBoxEngine } from '../../src/index.js'
import { CHANNEL, runPeerLossScenario } from '../helpers/peerLossScenario.js'

it(
  'reconnects a channel whose inbound connections dropped',
  { timeout: 180000 },
  t =>
    runPeerLossScenario(t, (dataPath, bootstrap) => {
      const node = new MostBoxEngine({ dataPath, bootstrap })
      return {
        node,
        join: () => node.createChannel(CHANNEL, 'public'),
        contents: async () =>
          (await node.getChannelMessages(CHANNEL)).map(m => m.content),
      }
    })
)
