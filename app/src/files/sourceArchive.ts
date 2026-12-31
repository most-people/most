import { Asset } from 'expo-asset'
import appConfig from '../../app.json'
// Made by metro.config.cjs before every build.
import sourceArchive from '../../assets/source.zip'

export const SOURCE_FILE_NAME = `mostbox-${appConfig.expo.version}-source.zip`

/** Copies the source code inside the app to a file; works offline. */
export async function getSourceArchiveUri() {
  const asset = await Asset.fromModule(sourceArchive).downloadAsync()
  return asset.localUri || asset.uri
}
