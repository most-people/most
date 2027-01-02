export const MAX_TEXT_PREVIEW_BYTES = 256 * 1024

const MAX_CHUNK_LENGTH = 4000

export function decodeUnknownFileText(
  bytes: ArrayBuffer | Uint8Array
): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    // Keep tabs and line breaks, but reject binary control characters.
    for (const character of text) {
      const code = character.charCodeAt(0)
      if (
        (code < 32 && code !== 9 && code !== 10 && code !== 13) ||
        code === 127
      )
        return null
    }
    return text
  } catch {
    return null
  }
}

/** Drops a character cut in half at the end of the first part of a file. */
export function trimPartialCharacter(bytes: Uint8Array) {
  for (let back = 1; back <= Math.min(4, bytes.length); back += 1) {
    const byte = bytes[bytes.length - back]
    if ((byte & 0xc0) === 0x80) continue
    const length = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1
    return length > back ? bytes.subarray(0, bytes.length - back) : bytes
  }
  return bytes
}

/** Parts for a list: one very long text block is slow to lay out on phones. */
export function splitTextPreview(text: string) {
  const chunks: string[] = []
  let rest = text.replace(/\r\n?/g, '\n')
  while (rest.length > MAX_CHUNK_LENGTH) {
    const newline = rest.lastIndexOf('\n', MAX_CHUNK_LENGTH)
    if (newline > 0) {
      chunks.push(rest.slice(0, newline))
      rest = rest.slice(newline + 1)
      continue
    }
    // Do not cut an emoji in half.
    const code = rest.charCodeAt(MAX_CHUNK_LENGTH - 1)
    const end = MAX_CHUNK_LENGTH - (code >= 0xd800 && code <= 0xdbff ? 1 : 0)
    chunks.push(rest.slice(0, end))
    rest = rest.slice(end)
  }
  chunks.push(rest)
  return chunks
}
