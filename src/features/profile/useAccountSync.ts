import { useCallback, useEffect, useState } from 'react'
import {
  fetchAccountSyncStatus,
  registerAccountSync,
  setKeepAllFiles,
  type AccountSyncStatus,
} from '~/lib/accountSync'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'

/** 登录或连接节点后自动登记同步子密钥。 */
export function useAccountSyncAutoRegister() {
  const syncKey = useUserStore(s => s.identity?.syncKey)
  const hasBackend = useAppStore(s => s.hasBackend)
  const nodeUrl = useAppStore(s => s.activeBackendUrl)

  useEffect(() => {
    if (!syncKey || !hasBackend) return
    registerAccountSync(syncKey).catch(() => {})
  }, [syncKey, hasBackend, nodeUrl])
}

export function useAccountSync() {
  const syncKey = useUserStore(s => s.identity?.syncKey)
  const hasBackend = useAppStore(s => s.hasBackend)
  const nodeUrl = useAppStore(s => s.activeBackendUrl)
  const [status, setStatus] = useState<AccountSyncStatus | null>(null)

  const refresh = useCallback(async () => {
    if (!syncKey || !hasBackend) {
      setStatus(null)
      return
    }
    try {
      let next = await fetchAccountSyncStatus()
      // 刚登录时自动登记可能还没完成；读到未登记就先登记（幂等）再读。
      if (!next.registered) {
        await registerAccountSync(syncKey)
        next = await fetchAccountSyncStatus()
      }
      setStatus(next)
    } catch {
      setStatus(null)
    }
  }, [syncKey, hasBackend])

  useEffect(() => {
    void refresh()
  }, [nodeUrl, refresh])

  const changeKeepAllFiles = useCallback(
    async (enabled: boolean) => {
      if (!syncKey) return
      try {
        await setKeepAllFiles(syncKey, enabled)
      } finally {
        await refresh()
      }
    },
    [syncKey, refresh]
  )

  return {
    available: Boolean(syncKey && hasBackend),
    devices: status?.registered ? (status.devices ?? 0) : 0,
    keepAllFiles: status?.keepAllFiles === true,
    missingFiles: status?.missingFiles ?? 0,
    setKeepAllFiles: changeKeepAllFiles,
  }
}
