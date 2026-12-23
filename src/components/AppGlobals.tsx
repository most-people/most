import { useEffect } from 'react'
import { useLocation } from '@tanstack/react-router'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'
import { Toast } from '~/components/ui'
import SeedUnlockModal from '~/components/SeedUnlockModal'
import GlobalDownloadTasks from '~/features/cid/GlobalDownloadTasks'
import { useAccountSyncAutoRegister } from '~/features/profile/useAccountSync'
import { useAccountProfileSync } from '~/features/profile/useAccountProfileSync'

export default function AppGlobals() {
  const pathname = useLocation({ select: location => location.pathname })
  const checkBackend = useAppStore(s => s.checkBackend)
  const initializeLocalData = useAppStore(s => s.initializeLocalData)
  const firstPath = useUserStore(s => s.firstPath)
  const initializeUser = useUserStore(s => s.initializeUser)
  const setFirstPath = useUserStore(s => s.setFirstPath)
  const toasts = useAppStore(s => s.toasts)
  const removeToast = useAppStore(s => s.removeToast)

  useAccountSyncAutoRegister()
  useAccountProfileSync()

  useEffect(() => {
    initializeLocalData()
    initializeUser()
    checkBackend()
  }, [checkBackend, initializeLocalData, initializeUser])

  useEffect(() => {
    if (firstPath) return
    setFirstPath(pathname || '/')
  }, [firstPath, pathname, setFirstPath])

  return (
    <>
      {toasts.map((t, i) => (
        <Toast
          key={t.id}
          message={t.message}
          type={t.type}
          onDone={() => removeToast(t.id)}
          index={i}
        />
      ))}

      <GlobalDownloadTasks />

      <SeedUnlockModal />
    </>
  )
}
