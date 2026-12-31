const { execFileSync } = require('node:child_process')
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

// Every build reads this file, so the app always carries the source it was
// built from (assets/source.zip). See sourceCode in product-profiles.json.
const productId = String(
  process.env.EXPO_PUBLIC_MOST_PRODUCT || process.env.MOST_PRODUCT || ''
)
  .trim()
  .toLowerCase()
if (['inkbox', 'mohe', '墨盒'].includes(productId)) {
  config.resolver.resolveRequest = (context, moduleName, platform) =>
    moduleName.endsWith('/assets/source.zip')
      ? { type: 'empty' }
      : context.resolveRequest(context, moduleName, platform)
} else {
  execFileSync(
    process.execPath,
    [
      path.resolve(__dirname, '../scripts/pack-source.mjs'),
      path.join(__dirname, 'assets/source.zip'),
    ],
    // Not stdout: the output of some Expo commands is parsed.
    { stdio: ['ignore', 'ignore', 'inherit'] }
  )
}

module.exports = config
