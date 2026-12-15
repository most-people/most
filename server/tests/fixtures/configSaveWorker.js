import { createNodeConfigStore } from '../../src/node/config.js'

const [configDir, maxFileSizeBytes] = process.argv.slice(2)
const store = createNodeConfigStore(configDir)

process.send?.({ type: 'ready' })
process.on('message', message => {
  if (message?.type !== 'start') return

  try {
    process.send?.({
      type: 'result',
      result: store.saveNodeConfigPatch({
        maxFileSizeBytes: Number(maxFileSizeBytes),
      }),
    })
  } catch (err) {
    process.send?.({ type: 'error', error: err.message })
  } finally {
    process.disconnect?.()
  }
})
