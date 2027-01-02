/** The first `maxBytes` of a file. */
export async function readFileBytes(uri: string, maxBytes: number) {
  const response = await fetch(uri)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const blob = await response.blob()
  const bytes = new Uint8Array(await blob.slice(0, maxBytes).arrayBuffer())
  return { bytes, size: blob.size }
}
