import { useEffect } from 'react'
import { api, getAuthenticatedWebSocketUrl } from '~server/src/utils/api'
import type { LocalizedTag } from '~/lib/localizedTag'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore, type UserIdentity } from '~/stores/userStore'

interface NodeProfile {
  displayName?: string
  avatar?: string
  tag?: LocalizedTag | null
  updatedAt?: number
}

function putProfile(identity: UserIdentity) {
  return api
    .put('/api/user/profile', {
      json: {
        displayName: identity.displayName || identity.username,
        avatar: identity.avatar || '',
        tag: identity.tag,
        updatedAt: identity.profileUpdatedAt,
      },
    })
    .json()
}

/**
 * 网页的资料（昵称、头像、标签）存在浏览器里；节点经账号同步收到其他设备改的
 * 资料后只存在节点上。这里把两边按更新时间对齐：节点的新就写回浏览器，浏览器
 * 的新就交给节点。连上节点时对齐一次，节点推送 `user:metadata:updated`
 * （scope 为 profile）时再对齐。
 */
async function reconcileProfile() {
  const identity = useUserStore.getState().identity
  if (!identity) return
  const profile = await api.get('/api/user/profile').json<NodeProfile | null>()
  const nodeTime = Number(profile?.updatedAt) || 0
  const localTime = identity.profileUpdatedAt || 0
  if (profile && nodeTime > localTime) {
    const current = useUserStore.getState().identity
    if (!current || current.address !== identity.address) return
    useUserStore.getState().setUserIdentity({
      ...current,
      displayName: profile.displayName || current.displayName,
      avatar: profile.avatar || undefined,
      tag: Object.prototype.hasOwnProperty.call(profile, 'tag')
        ? profile.tag
        : current.tag,
      profileUpdatedAt: nodeTime,
    })
    return
  }
  if (localTime > nodeTime) await putProfile(identity)
}

export function useAccountProfileSync() {
  const address = useUserStore(s => s.identity?.address)
  const hasBackend = useAppStore(s => s.hasBackend)
  const nodeUrl = useAppStore(s => s.activeBackendUrl)

  useEffect(() => {
    if (!address || hasBackend !== true) return
    let cancelled = false
    let ws: WebSocket | null = null
    let reconnectTimer: number | null = null
    let reconnectAttempts = 0

    const reconcile = () => {
      if (!cancelled) reconcileProfile().catch(() => {})
    }

    const scheduleReconnect = () => {
      if (cancelled) return
      reconnectAttempts += 1
      const delay = Math.min(1000 * 2 ** reconnectAttempts, 30000)
      reconnectTimer = window.setTimeout(connect, delay)
    }

    async function connect() {
      try {
        const socket = new WebSocket(await getAuthenticatedWebSocketUrl('/ws'))
        if (cancelled) {
          socket.close()
          return
        }
        ws = socket
        socket.onopen = () => {
          reconnectAttempts = 0
          reconcile()
        }
        socket.onmessage = event => {
          try {
            const { event: name, data } = JSON.parse(event.data)
            if (name === 'user:metadata:updated' && data?.scope === 'profile') {
              reconcile()
            }
          } catch {}
        }
        socket.onclose = scheduleReconnect
      } catch {
        scheduleReconnect()
      }
    }

    reconcile()
    void connect()
    return () => {
      cancelled = true
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      if (ws) {
        ws.onclose = null
        ws.close()
      }
    }
  }, [address, hasBackend, nodeUrl])
}
