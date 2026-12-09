// application/x-www-form-urlencoded parsing as in the WHATWG URL standard
// (what URLSearchParams does), for runtimes without a complete
// URLSearchParams (React Native). most:// link queries use it
// (docs/protocol/v2/identifiers.md §2.2). No imports: the mobile core and the
// app UI both load this file.

const REPLACEMENT = 0xfffd

// UTF-8 encode, lone surrogates as U+FFFD (a USVString conversion).
function utf8Encode(input) {
  const bytes = []
  for (let i = 0; i < input.length; i += 1) {
    let cp = input.charCodeAt(i)
    if (cp >= 0xd800 && cp <= 0xdbff) {
      const next = input.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00)
        i += 1
      } else {
        cp = REPLACEMENT
      }
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      cp = REPLACEMENT
    }
    if (cp < 0x80) bytes.push(cp)
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f))
    else if (cp < 0x10000) {
      bytes.push(
        0xe0 | (cp >> 12),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      )
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      )
    }
  }
  return bytes
}

function isHex(byte) {
  return (
    (byte >= 0x30 && byte <= 0x39) ||
    (byte >= 0x41 && byte <= 0x46) ||
    (byte >= 0x61 && byte <= 0x66)
  )
}

// Percent-decode: "%XX" with two hex digits becomes that byte; any other "%"
// stays as it is.
function percentDecode(bytes) {
  const out = []
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i]
    if (byte === 0x25 && isHex(bytes[i + 1]) && isHex(bytes[i + 2])) {
      out.push(parseInt(String.fromCharCode(bytes[i + 1], bytes[i + 2]), 16))
      i += 2
    } else {
      out.push(byte)
    }
  }
  return out
}

// UTF-8 decode without BOM, invalid sequences as U+FFFD (Encoding standard
// UTF-8 decoder).
function utf8Decode(bytes) {
  let out = ''
  let codePoint = 0
  let needed = 0
  let seen = 0
  let lower = 0x80
  let upper = 0xbf
  const emit = cp => {
    out += String.fromCodePoint(cp)
  }
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i]
    if (needed === 0) {
      if (byte <= 0x7f) emit(byte)
      else if (byte >= 0xc2 && byte <= 0xdf) {
        needed = 1
        codePoint = byte & 0x1f
      } else if (byte >= 0xe0 && byte <= 0xef) {
        if (byte === 0xe0) lower = 0xa0
        if (byte === 0xed) upper = 0x9f
        needed = 2
        codePoint = byte & 0x0f
      } else if (byte >= 0xf0 && byte <= 0xf4) {
        if (byte === 0xf0) lower = 0x90
        if (byte === 0xf4) upper = 0x8f
        needed = 3
        codePoint = byte & 0x07
      } else {
        emit(REPLACEMENT)
      }
      continue
    }
    if (byte < lower || byte > upper) {
      codePoint = needed = seen = 0
      lower = 0x80
      upper = 0xbf
      emit(REPLACEMENT)
      i -= 1 // process this byte again as the start of a sequence
      continue
    }
    lower = 0x80
    upper = 0xbf
    codePoint = (codePoint << 6) | (byte & 0x3f)
    seen += 1
    if (seen === needed) {
      emit(codePoint)
      codePoint = needed = seen = 0
    }
  }
  if (needed !== 0) emit(REPLACEMENT)
  return out
}

function decodePart(value) {
  return utf8Decode(percentDecode(utf8Encode(value.replace(/\+/g, ' '))))
}

/**
 * Name-value pairs of a query string, like `[...new URLSearchParams(query)]`:
 * one leading "?" is dropped, empty parts are skipped, "+" is a space.
 * @param {string} query
 * @returns {Array<[string, string]>}
 */
export function parseFormUrlencoded(query) {
  const input = query.startsWith('?') ? query.slice(1) : query
  const pairs = []
  for (const part of input.split('&')) {
    if (!part) continue
    const separator = part.indexOf('=')
    const name = separator === -1 ? part : part.slice(0, separator)
    const value = separator === -1 ? '' : part.slice(separator + 1)
    pairs.push([decodePart(name), decodePart(value)])
  }
  return pairs
}

/**
 * The query of a most:// link (identifiers.md §2.2): only `filename` is
 * allowed; the first one counts, trimmed.
 * @param {string} query
 * @returns {{ fileName: string, unsupportedParam: string | null }}
 */
export function parseMostLinkQuery(query) {
  let fileName = null
  for (const [name, value] of parseFormUrlencoded(query)) {
    if (name !== 'filename') return { fileName: '', unsupportedParam: name }
    if (fileName === null) fileName = value
  }
  return { fileName: (fileName || '').trim(), unsupportedParam: null }
}
