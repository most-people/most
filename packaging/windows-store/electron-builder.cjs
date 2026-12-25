// Microsoft Store package. The Store signs it after certification, so it is
// built unsigned here. Partner Center assigns the three identity values under
// "Product identity" once the app name is reserved.
const { build } = require('../../package.json')

const { STORE_IDENTITY_NAME, STORE_PUBLISHER, STORE_PUBLISHER_DISPLAY_NAME } =
  process.env
const identity = [
  STORE_IDENTITY_NAME,
  STORE_PUBLISHER,
  STORE_PUBLISHER_DISPLAY_NAME,
]
const hasIdentity = identity.every(Boolean)

if (!hasIdentity && identity.some(Boolean)) {
  throw new Error(
    'Set STORE_IDENTITY_NAME, STORE_PUBLISHER and STORE_PUBLISHER_DISPLAY_NAME together'
  )
}

module.exports = {
  ...build,
  directories: {
    ...build.directories,
    buildResources: 'packaging/windows-store',
  },
  win: { ...build.win, target: ['appx'] },
  appx: {
    // Without the real identity the package is for local tests only.
    artifactName: `\${productName}-\${version}-win-\${arch}-store${hasIdentity ? '' : '-test'}.\${ext}`,
    applicationId: 'MostBox',
    identityName: hasIdentity ? STORE_IDENTITY_NAME : 'MostPeople.MostBox.Test',
    publisher: hasIdentity ? STORE_PUBLISHER : 'CN=MostBox-Test',
    publisherDisplayName: hasIdentity
      ? STORE_PUBLISHER_DISPLAY_NAME
      : 'MostBox Test',
    backgroundColor: '#1D1D1F',
    languages: ['en-US', 'zh-CN', 'zh-TW'],
    minVersion: '10.0.17763.0',
    maxVersionTested: '10.0.26100.0',
  },
}
