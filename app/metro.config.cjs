const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

// The games screen imports the Gomoku rules from the server core
// (server/src/core/gomoku.js, no imports of its own), so both apps play by
// one copy of the rules.
config.watchFolders = Array.from(
  new Set([
    ...(config.watchFolders || []),
    path.resolve(__dirname, '../server/src/core'),
    path.resolve(__dirname, '../server/src/utils'),
  ])
)

config.resolver.sourceExts = Array.from(
  new Set([...config.resolver.sourceExts, 'mjs'])
)
config.resolver.assetExts = Array.from(
  new Set([...config.resolver.assetExts, 'bundle'])
)

module.exports = config
