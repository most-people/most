import { parseMostLink } from '~server/src/core/mostLink.js'
import {
  buildChatSharePath,
  buildChatShareUrl,
} from '~server/src/core/chatRoom.js'
import { encodeShareFileName } from '~server/src/core/shareText.js'
import { buildNodeInviteLink, nodeInviteBase } from '~/lib/nodeInviteLink'

const viteEnv = (
  import.meta as ImportMeta & {
    readonly env?: Record<string, string | undefined>
  }
).env

// 网页分享链接的站点；第三方发行可在构建时用 VITE_CID_SHARE_ORIGIN 换成自己的站点。
export const MOST_BOX_SHARE_ORIGIN = (
  viteEnv?.VITE_CID_SHARE_ORIGIN || 'https://most.box'
).replace(/\/+$/, '')

function getShareFileName(fileName?: string) {
  const trimmedFileName = String(fileName || '').trim()
  if (!trimmedFileName) return ''

  return trimmedFileName.split(/[\\/]/).at(-1)?.trim() || ''
}

export function buildMostShareLink(cid: string, fileName?: string) {
  const trimmedFileName = getShareFileName(fileName)

  if (!trimmedFileName) return `most://${cid}`

  return `most://${cid}?filename=${encodeURIComponent(trimmedFileName)}`
}

/**
 * The most:// link for a /cid/ page address. Chat apps add their own query
 * parameters to a shared address, so only the file name is kept.
 */
export function buildMostLinkFromRoute(cid: string, searchStr: string) {
  const fileName = searchStr
    .replace(/^\?/, '')
    .split('&')
    .find(pair => pair.startsWith('filename='))
  return `most://${cid}${fileName ? `?${fileName}` : ''}`
}

export function buildCidSharePath(cid: string, fileName?: string) {
  const trimmedFileName = getShareFileName(fileName)
  const cidPath = `/cid/${encodeURIComponent(cid)}`

  if (!trimmedFileName) return cidPath

  return `${cidPath}?filename=${encodeShareFileName(trimmedFileName)}`
}

export function buildCidShareLink(cid: string, fileName?: string) {
  return `${MOST_BOX_SHARE_ORIGIN}${buildCidSharePath(cid, fileName)}`
}

/**
 * The channel link to share, on the share site rather than this page's own
 * address. With a remote node it also carries that node and its invite, so a
 * friend without a node connects and lands in the channel from one link.
 */
export function buildChannelShareLink(input: {
  channelId: string
  pageOrigin: string
  remoteNode: { url: string; invite: string } | null
}) {
  const { channelId, pageOrigin, remoteNode } = input
  if (!remoteNode) {
    return {
      url: buildChatShareUrl(channelId, MOST_BOX_SHARE_ORIGIN),
      includesNode: false,
    }
  }
  // Browsers block an https page from calling an http node, so such a node
  // keeps this page's address, or its own when the page has none to share.
  let base = MOST_BOX_SHARE_ORIGIN
  if (!/^https:/i.test(remoteNode.url)) {
    base = /^https?:/.test(pageOrigin)
      ? pageOrigin
      : nodeInviteBase(pageOrigin, remoteNode.url)
  }
  return {
    url: buildNodeInviteLink({
      base,
      node: remoteNode.url,
      invite: remoteNode.invite,
      to: buildChatSharePath(channelId),
    }),
    includesNode: true,
  }
}

export function createCidRoutePathFromDownloadInput(input: string) {
  const parsed = parseMostLink(input)
  if (parsed.errorCode || !parsed.cid) return ''

  return buildCidSharePath(
    parsed.cid,
    parsed.fileName === parsed.cid ? undefined : parsed.fileName
  )
}
