import type { NodeState } from '../mobileCore/types'
import type { MessageKey } from '../i18n/messages'
import { PRODUCT_PROFILE } from '../product/productProfile'

export type ConnectionLevel = 'ok' | 'pending' | 'idle' | 'warn' | 'error'

export type ConnectionStatus = {
  level: ConnectionLevel
  titleKey: MessageKey
  detailKey: MessageKey
  /** 展示在标题/详情里的插值参数 */
  params: { count: number; source: string; from: string }
}

export type ConnectionStatusInput = {
  node: Pick<
    NodeState,
    'status' | 'mode' | 'authenticated' | 'peerCount' | 'endpoint'
  > & { error?: string; networkOnline?: boolean; fallbackFrom?: string }
  /** 聊天 WebSocket 是否已连上；本机节点不使用 WebSocket，传 true */
  chatConnected: boolean
  /** 是否已有需要同步的频道 */
  hasChannels: boolean
  /** 当前打开频道的在线节点数；未知时不传，走节点整体数据 */
  channelPeers?: number | null
  /** 平台只能使用远程节点（如 Web）时传 true，覆盖 node.mode 判断 */
  remote?: boolean
}

export function getConnectionSource(
  node: Pick<NodeState, 'endpoint'>,
  remote: boolean
) {
  if (!remote) return ''
  const endpoint = node.endpoint || ''
  try {
    return new URL(endpoint).host
  } catch {
    return endpoint
  }
}

type ChatDetailKey = {
  [K in MessageKey]: `${K}Files` extends MessageKey ? K : never
}[MessageKey]

/** Without chat, the wording about files instead of messages. */
const detail = (key: ChatDetailKey): MessageKey =>
  PRODUCT_PROFILE.features.chat ? key : `${key}Files`

/** 把节点与聊天连接状态归并为用户可读的单一状态。 */
export function getConnectionStatus({
  node,
  chatConnected,
  hasChannels,
  channelPeers,
  remote: remoteOverride,
}: ConnectionStatusInput): ConnectionStatus {
  const remote = remoteOverride ?? node.mode === 'remote'
  const inChannel = typeof channelPeers === 'number'
  const params = {
    count: Math.max(
      0,
      Math.floor(inChannel ? channelPeers : node.peerCount || 0)
    ),
    source: getConnectionSource(node, remote),
    from: getConnectionSource({ endpoint: node.fallbackFrom }, true),
  }
  const make = (
    level: ConnectionLevel,
    titleKey: MessageKey,
    detailKey: MessageKey
  ): ConnectionStatus => ({ level, titleKey, detailKey, params })

  if (node.status === 'starting' && remote && node.error)
    return make(
      'pending',
      'status.reconnecting.title',
      detail('status.reconnecting.detail')
    )
  if (node.status === 'starting')
    return make('pending', 'status.starting.title', 'status.starting.detail')
  if (node.status !== 'ready')
    return make(
      'error',
      'status.offline.title',
      !remote
        ? detail('status.offline.localDetail')
        : params.source
          ? detail('status.offline.remoteDetail')
          : detail('status.offline.noNodeDetail')
    )
  if (remote && node.authenticated !== true)
    return make('warn', 'status.login.title', detail('status.login.detail'))
  if (remote && hasChannels && !chatConnected)
    return make(
      'pending',
      'status.reconnecting.title',
      detail('status.reconnecting.detail')
    )
  if (node.fallbackFrom)
    return make(
      'warn',
      'status.fallback.title',
      params.source ? 'status.fallback.detail' : 'status.fallback.localDetail'
    )
  if (node.networkOnline === false)
    return make(
      'error',
      'status.network.title',
      detail('status.network.detail')
    )
  if (params.count === 0)
    return make(
      'idle',
      inChannel ? 'status.channelAlone.title' : 'status.alone.title',
      detail('status.alone.detail')
    )
  return make(
    'ok',
    inChannel
      ? params.count === 1
        ? 'status.channelConnected.title.one'
        : 'status.channelConnected.title'
      : params.count === 1
        ? 'status.connected.title.one'
        : 'status.connected.title',
    remote ? 'status.connected.remoteDetail' : 'status.connected.localDetail'
  )
}
