// Web share links inside ordinary text, shared by the web page and the mobile
// app. No package imports: the mobile build cannot resolve them from here.

/**
 * Like encodeURIComponent, also for the characters where chat apps cut a link
 * short, such as the brackets in "report (1).pdf".
 *
 * @param {string} fileName
 */
export function encodeShareFileName(fileName) {
  return encodeURIComponent(fileName).replace(
    /[!'()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  )
}

/**
 * Drops the query parameters chat apps add to a shared web address.
 *
 * @param {string} link
 */
export function keepFileNameOnly(link) {
  if (!/^https?:/i.test(link)) return link
  const [address, query = ''] = link.split('#')[0].split('?')
  const fileName = query.split('&').find(pair => pair.startsWith('filename='))
  return fileName ? `${address}?${fileName}` : address
}

/**
 * Finds the file link in pasted text, such as a whole forwarded message.
 *
 * @param {string} input
 */
export function extractReceiveLink(input) {
  const text = input.trim()
  if (/^(?:most|https?):\/\//i.test(text)) {
    return keepFileNameOnly(text.split(/[\r\n]/)[0].trim())
  }
  const match = /most:\/\/\S+|https?:\/\/[^\s/]+\/cid\/\S+/i.exec(text)
  return match
    ? keepFileNameOnly(match[0].replace(/[，。；、）】》」,;]+$/u, ''))
    : text
}
