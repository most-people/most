// Channel names follow the rules for one domain label, so a name in any
// script joins as "xn--" + Punycode and is shown decoded: see
// docs/protocol/v2/channel-keys.md §4 and
// docs/protocol/vectors/v2/channel-name.json. Shared by the web page and the
// mobile app; each passes in its own tr46, because a file outside app/ cannot
// import packages the app installed.
import { isChannelCredential } from './chatRoom.js'

// UTS #46 as for registering a domain, not the lenient form for lookups.
const DOMAIN_RULES = {
  checkHyphens: true,
  checkBidi: true,
  checkJoiners: true,
  useSTD3ASCIIRules: true,
  verifyDNSLength: true,
}
// Longer than any input that fits a label; keeps a large paste cheap.
const MAX_INPUT_LENGTH = 253

/**
 * @param {{
 *   toASCII: (domain: string, options?: object) => string | null,
 *   toUnicode: (domain: string, options?: object) => { domain: string, error: boolean },
 * }} tr46
 */
export function createChannelNames({ toASCII, toUnicode }) {
  function encode(input) {
    const text = String(input || '').trim()
    if (isChannelCredential(text)) return text.toLowerCase()
    if (text.length > MAX_INPUT_LENGTH) return ''
    const id = toASCII(text, DOMAIN_RULES)
    return id && !id.includes('.') ? id : ''
  }

  /**
   * The channel ID for what someone typed. Input that breaks the rules comes
   * back only lowercased, and `isJoinableId` is false for it.
   *
   * @param {unknown} input
   * @returns {string}
   */
  function toChannelId(input) {
    return (
      encode(input) ||
      String(input || '')
        .trim()
        .toLowerCase()
    )
  }

  /**
   * A private credential, or a public name in the form nodes accept.
   *
   * @param {string} id
   * @returns {boolean}
   */
  function isJoinableId(id) {
    return Boolean(id) && encode(id) === id
  }

  /**
   * The name to show for a channel ID; any other text stays as it is.
   *
   * @param {string} id
   * @returns {string}
   */
  function toChannelName(id) {
    return id.startsWith('xn--') && isJoinableId(id)
      ? toUnicode(id, DOMAIN_RULES).domain
      : id
  }

  return { toChannelId, isJoinableId, toChannelName }
}
