import { buildMostLink, parseMostLink, type IncomingMostLink } from './protocol'
import { DISTRIBUTION, getReceivedFileName } from './storeFilePolicy'

export function toReceivedIntent(
  intent: IncomingMostLink,
  distribution = DISTRIBUTION
): IncomingMostLink {
  const fileName = getReceivedFileName(intent.fileName, distribution)
  if (fileName === intent.fileName) return intent
  return { ...intent, fileName, link: buildMostLink(intent.cid, fileName) }
}

export function inspectReceiveLink(
  link: string,
  distribution = DISTRIBUTION
): IncomingMostLink {
  const normalizedLink = link.trim()
  const parsed = parseMostLink(normalizedLink)
  return toReceivedIntent({ link: normalizedLink, ...parsed }, distribution)
}
