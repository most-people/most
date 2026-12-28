import {
  buildMostLink,
  parseIncomingMostLink,
  parseMostLink,
  type IncomingMostLink,
} from './protocol'

function readShareOrigin() {
  // Expo inlines EXPO_PUBLIC_* variables at bundle time.
  if (typeof process !== 'undefined') {
    return process.env.EXPO_PUBLIC_CID_SHARE_ORIGIN
  }
  return undefined
}

// 网页分享链接的站点，与网页端的 VITE_CID_SHARE_ORIGIN 对应；第三方发行可在构建时替换。
export const CID_SHARE_ORIGIN = (
  readShareOrigin() || 'https://most.box'
).replace(/\/+$/, '')

/**
 * The web link for people who may not have the app: a most:// link does
 * nothing for them, while the web page explains what to install and then
 * opens the same most:// link.
 */
export function buildWebShareLink(mostLink: string, origin = CID_SHARE_ORIGIN) {
  const { cid, fileName } = parseMostLink(mostLink)
  const base = `${origin}/cid/${cid}`
  if (!fileName || fileName === cid) return base
  // 聊天软件识别链接时常在这些字符处截断。
  const encoded = encodeURIComponent(fileName).replace(
    /[!'()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  )
  return `${base}?filename=${encoded}`
}

/** Drops the query parameters chat apps add to a shared web address. */
function keepFileNameOnly(link: string) {
  if (!/^https?:/i.test(link)) return link
  const [address, query = ''] = link.split('#')[0].split('?')
  const fileName = query.split('&').find(pair => pair.startsWith('filename='))
  return fileName ? `${address}?${fileName}` : address
}

/** Finds the file link in pasted text, such as a whole forwarded message. */
export function extractReceiveLink(input: string) {
  const text = input.trim()
  if (/^(?:most|https?):\/\//i.test(text)) {
    return keepFileNameOnly(text.split(/[\r\n]/)[0].trim())
  }
  const match = /most:\/\/\S+|https?:\/\/[^\s/]+\/cid\/\S+/i.exec(text)
  return match
    ? keepFileNameOnly(match[0].replace(/[，。；、）】》」,;]+$/u, ''))
    : text
}

/** A chat message that is only a web share link, as the same most:// intent. */
export function parseIncomingWebShareLink(
  input: string,
  origin = CID_SHARE_ORIGIN
): IncomingMostLink | null {
  const text = input.trim()
  if (!text.startsWith(`${origin}/cid/`) || /\s/.test(text)) return null
  const { cid, fileName } = parseMostLink(keepFileNameOnly(text))
  return parseIncomingMostLink(
    buildMostLink(cid, fileName === cid ? '' : fileName)
  )
}
