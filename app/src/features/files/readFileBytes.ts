import b4a from 'b4a'
import * as FileSystem from 'expo-file-system/legacy'

const CHUNK_BYTES = 1024 * 1024

/** The first `maxBytes` of a file. */
export async function readFileBytes(uri: string, maxBytes: number) {
  const info = await FileSystem.getInfoAsync(uri)
  if (!info.exists) throw new Error('File is missing')
  const size = Math.min(info.size, maxBytes)
  const chunks: Uint8Array[] = []
  for (let position = 0; position < size; position += CHUNK_BYTES) {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      position,
      length: Math.min(CHUNK_BYTES, size - position),
    })
    chunks.push(b4a.from(base64, 'base64'))
  }
  return { bytes: b4a.concat(chunks) as Uint8Array, size: info.size }
}
