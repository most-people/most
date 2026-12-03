import { useCallback, useState, useSyncExternalStore } from 'react'
import { api } from '~server/src/utils/api'
import {
  decryptAccountBackup,
  encryptAccountBackup,
} from '~server/src/utils/accountBackup.js'
import { useAppStore } from '~/stores/useAppStore'
import {
  listBackupFiles,
  pickBackupDirectory,
  readBackupAccountText,
  readBackupFile,
  supportsBackupDirectory,
  writeBackupDirectory,
} from '~/features/profile/backupDirectory'
import { formatBytes } from '~/lib/format'
import { useUserStore, type UserIdentity } from '~/stores/userStore'
import { isLocale, useI18n, type Locale } from '~/lib/i18n'
import { normalizeLocalizedTag, type LocalizedTag } from '~/lib/localizedTag'
import {
  isAppearancePreference,
  type AppearancePreference,
} from '~/lib/appearance'
type AccountBackupAction = 'export' | 'import' | null
type AccountBackupProfile = AccountBackupPayload['profile']
type AccountBackupPreferences = AccountBackupPayload['preferences']
type AccountBackupTheme = AppearancePreference
type RestoreConfirmRequest = () => boolean | Promise<boolean>
type RestorePayloadOptions = {
  confirm?: boolean
  requestConfirm?: RestoreConfirmRequest
}
type AccountBackupImportResult = {
  entriesVerified?: number
  entriesRestored?: number
  entriesRejected?: number
}
type ImportLocalBackupOptions = {
  requestConfirm?: RestoreConfirmRequest
}
type FileRestoreCounts = {
  restored: number
  present: number
  rejected: number
  missing: number
  failed: number
}

const subscribeNever = () => () => {}

function backupBaseName(address: string) {
  return `${address.slice(-4)}-most-account-${new Date().toISOString().slice(0, 10)}`
}

async function fetchBackupFile(cid: string) {
  const res = await api.get(`/api/files/${cid}/download`, {
    timeout: false,
    throwHttpErrors: false,
  })
  return res.ok ? res.body : null
}

async function uploadBackupFile(cid: string, file: File) {
  const formData = new FormData()
  formData.append('file', file, cid)
  const res = await api.post(`/api/user/import/files/${cid}`, {
    body: formData,
    timeout: false,
    throwHttpErrors: false,
  })
  if (res.status === 422) return 'rejected'
  if (!res.ok) return 'failed'
  const data = (await res.json()) as { alreadyPresent?: boolean }
  return data.alreadyPresent ? 'present' : 'restored'
}

interface AccountBackupPayload {
  type: 'mostbox.account-backup'
  schemaVersion: number
  ownerAddress: string
  exportedAt: string
  profile?: {
    displayName?: string
    avatar?: string
    tag?: LocalizedTag | null
    updatedAt?: number
  } | null
  preferences?: {
    theme?: AccountBackupTheme
    locale?: Locale
  } | null
  files?: unknown[]
  trashFiles?: unknown[]
  channels?: unknown[]
  messages?: Record<string, unknown[]>
  summary?: {
    channels?: number
    entries?: number
    files?: number
    fileBytesIncluded?: boolean
    filesIncluded?: number
    filesSkipped?: number
    fileBytes?: number
  }
  notes?: unknown[]
  noteVault?: unknown
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function hasLocalData(payload: AccountBackupPayload) {
  return Boolean(
    payload.profile ||
    payload.preferences ||
    payload.files?.length ||
    payload.channels?.length
  )
}

function sortByStringField(items: unknown[] | undefined, field: string) {
  return [...(Array.isArray(items) ? items : [])].sort((a, b) =>
    String((a as Record<string, unknown>)?.[field] || '').localeCompare(
      String((b as Record<string, unknown>)?.[field] || '')
    )
  )
}

function getComparablePayload(payload: AccountBackupPayload) {
  return {
    type: payload.type,
    schemaVersion: payload.schemaVersion,
    ownerAddress: payload.ownerAddress.toLowerCase(),
    profile: payload.profile || null,
    preferences: payload.preferences || null,
    files: sortByStringField(payload.files, 'cid'),
    channels: sortByStringField(payload.channels, 'channelKey'),
  }
}

function hasDifferentBackupData(
  localPayload: AccountBackupPayload,
  backupPayload: AccountBackupPayload
) {
  return (
    JSON.stringify(getComparablePayload(localPayload)) !==
    JSON.stringify(getComparablePayload(backupPayload))
  )
}

async function readRestoredProfile(fallback: AccountBackupProfile) {
  try {
    return await api.get<AccountBackupProfile>('/api/user/profile').json()
  } catch {
    return fallback || null
  }
}

function normalizeBackupPreferences(input: AccountBackupPreferences) {
  if (!input || typeof input !== 'object') return null
  return {
    theme: isAppearancePreference(input.theme) ? input.theme : undefined,
    locale: isLocale(input.locale) ? input.locale : undefined,
  }
}

function applyProfileToIdentity(
  identity: UserIdentity,
  profile: AccountBackupProfile
) {
  if (!profile) return identity
  const updatedAt = Number(profile.updatedAt)
  const hasTag = Object.prototype.hasOwnProperty.call(profile, 'tag')
  const normalizedTag =
    profile.tag === null ? null : normalizeLocalizedTag(profile.tag)
  return {
    ...identity,
    displayName: profile.displayName || identity.username,
    avatar: profile.avatar || undefined,
    ...(hasTag && (profile.tag === null || normalizedTag)
      ? { tag: normalizedTag }
      : {}),
    profileUpdatedAt:
      Number.isFinite(updatedAt) && updatedAt > 0
        ? Math.floor(updatedAt)
        : Date.now(),
  }
}

export function useAccountBackup() {
  const { locale, setLocale, t } = useI18n()
  const addToast = useAppStore(s => s.addToast)
  const hasBackend = useAppStore(s => s.hasBackend)
  const openConnectModal = useAppStore(s => s.openConnectModal)
  const setAppearance = useAppStore(s => s.setAppearance)
  const openLoginModal = useUserStore(s => s.openLoginModal)
  const setUserIdentity = useUserStore(s => s.setUserIdentity)
  const [action, setAction] = useState<AccountBackupAction>(null)
  const directorySupported = useSyncExternalStore(
    subscribeNever,
    supportsBackupDirectory,
    () => false
  )
  const requireWallet = useCallback(() => {
    const currentWallet = useUserStore.getState().wallet
    if (currentWallet) return currentWallet
    openLoginModal()
    return null
  }, [openLoginModal])

  const requireBackend = useCallback(() => {
    if (useAppStore.getState().hasBackend === true) return true
    openConnectModal()
    addToast(t('profile.backup.error.backendRequired'), 'error')
    return false
  }, [addToast, openConnectModal, t])

  const buildPayload = useCallback(async (): Promise<AccountBackupPayload> => {
    const currentWallet = useUserStore.getState().wallet
    if (!currentWallet) {
      throw new Error(t('profile.backup.error.loginRequired'))
    }
    if (!requireBackend()) {
      throw new Error(t('profile.backup.error.backendRequired'))
    }
    const metadata = await api
      .get<AccountBackupPayload>('/api/user/export')
      .json()
    const currentIdentity = useUserStore.getState().identity
    const profile = currentIdentity
      ? {
          displayName: currentIdentity.displayName || currentIdentity.username,
          avatar: currentIdentity.avatar || '',
          tag: currentIdentity.tag,
          updatedAt: Number(currentIdentity.profileUpdatedAt) || Date.now(),
        }
      : metadata.profile
    const payload: AccountBackupPayload = {
      ...metadata,
      type: 'mostbox.account-backup',
      schemaVersion: 2,
      ownerAddress: currentWallet.address.toLowerCase(),
      exportedAt: new Date().toISOString(),
      profile,
      preferences: {
        theme: useAppStore.getState().appearance,
        locale,
      },
    }
    return payload
  }, [locale, requireBackend, t])

  const restorePayload = useCallback(
    async (
      payload: AccountBackupPayload,
      options: RestorePayloadOptions = {}
    ) => {
      const currentWallet = requireWallet()
      if (!currentWallet || !requireBackend()) return false
      if (
        payload.ownerAddress.toLowerCase() !==
        currentWallet.address.toLowerCase()
      ) {
        throw new Error(t('profile.backup.error.ownerMismatch'))
      }

      const migratedPayload: AccountBackupPayload = { ...payload }
      delete migratedPayload.notes
      delete migratedPayload.noteVault

      if (options.confirm !== false) {
        const localPayload = await buildPayload()
        if (
          hasLocalData(localPayload) &&
          hasDifferentBackupData(localPayload, migratedPayload)
        ) {
          const confirmed = options.requestConfirm
            ? await options.requestConfirm()
            : false
          if (!confirmed) {
            addToast(t('profile.backup.toast.cancelRestore'), 'info')
            return false
          }
        }
      }

      const response = await api
        .post<{ success: boolean; result?: AccountBackupImportResult }>(
          '/api/user/import',
          { json: migratedPayload }
        )
        .json()
      const restoredPreferences = normalizeBackupPreferences(
        migratedPayload.preferences
      )
      if (restoredPreferences?.theme) {
        setAppearance(restoredPreferences.theme)
      }
      if (restoredPreferences?.locale) {
        setLocale(restoredPreferences.locale)
      }
      const currentIdentity = useUserStore.getState().identity
      const restoredProfile = await readRestoredProfile(migratedPayload.profile)
      if (currentIdentity && restoredProfile) {
        setUserIdentity(
          applyProfileToIdentity(currentIdentity, restoredProfile)
        )
      }
      return response.result || {}
    },
    [
      addToast,
      buildPayload,
      requireBackend,
      requireWallet,
      setUserIdentity,
      setAppearance,
      setLocale,
      t,
    ]
  )

  const exportLocalBackup = useCallback(async () => {
    const currentWallet = requireWallet()
    if (!currentWallet || !requireBackend()) return
    const seed = await useUserStore.getState().unlockSeed()
    if (!seed) return
    setAction('export')
    try {
      const payload = await buildPayload()
      const encrypted = encryptAccountBackup(payload, seed)
      const blob = new Blob([encrypted], { type: 'text/plain' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${backupBaseName(currentWallet.address)}.txt`
      link.click()
      URL.revokeObjectURL(url)
      addToast(
        t('profile.backup.toast.exportedLocal', {
          channels: payload.channels?.length || 0,
          entries: payload.summary?.entries || 0,
          files: payload.files?.length || 0,
        }),
        'success'
      )
    } catch (err: unknown) {
      addToast(
        getErrorMessage(err, t('profile.backup.error.exportFailed')),
        'error'
      )
    } finally {
      setAction(null)
    }
  }, [addToast, buildPayload, requireBackend, requireWallet, t])

  const exportDirectoryBackup = useCallback(async () => {
    const currentWallet = requireWallet()
    if (!currentWallet || !requireBackend()) return
    const seed = await useUserStore.getState().unlockSeed()
    if (!seed) return
    const parent = await pickBackupDirectory('readwrite').catch(
      (err: unknown) => {
        addToast(
          getErrorMessage(err, t('profile.backup.error.exportFailed')),
          'error'
        )
        return null
      }
    )
    if (!parent) return
    setAction('export')
    try {
      const payload = await buildPayload()
      const written = await writeBackupDirectory(
        parent,
        backupBaseName(currentWallet.address),
        listBackupFiles(payload.files),
        fetchBackupFile,
        result =>
          encryptAccountBackup(
            {
              ...payload,
              summary: {
                ...payload.summary,
                fileBytesIncluded: result.included > 0,
                filesIncluded: result.included,
                filesSkipped: result.skipped,
                fileBytes: result.bytes,
              },
            },
            seed
          )
      )
      addToast(
        t('profile.backup.toast.exportedDirectory', {
          channels: payload.channels?.length || 0,
          entries: payload.summary?.entries || 0,
          included: written.included,
          size: formatBytes(written.bytes),
          skipped: written.skipped,
        }),
        written.skipped ? 'info' : 'success'
      )
    } catch (err: unknown) {
      addToast(
        getErrorMessage(err, t('profile.backup.error.exportFailed')),
        'error'
      )
    } finally {
      setAction(null)
    }
  }, [addToast, buildPayload, requireBackend, requireWallet, t])

  const importDirectoryBackup = useCallback(
    async (options: ImportLocalBackupOptions = {}) => {
      const currentWallet = requireWallet()
      if (!currentWallet || !requireBackend()) return
      const root = await pickBackupDirectory('read').catch((err: unknown) => {
        addToast(
          getErrorMessage(err, t('profile.backup.error.importFailed')),
          'error'
        )
        return null
      })
      if (!root) return
      const seed = await useUserStore.getState().unlockSeed()
      if (!seed) return
      setAction('import')
      try {
        const payload = decryptAccountBackup(
          await readBackupAccountText(root),
          seed
        ) as AccountBackupPayload
        const restored = await restorePayload(payload, {
          requestConfirm: options.requestConfirm,
        })
        if (!restored) return
        // 先导入清单，节点才接受这些 CID 的字节。
        const counts: FileRestoreCounts = {
          restored: 0,
          present: 0,
          rejected: 0,
          missing: 0,
          failed: 0,
        }
        for (const { cid } of listBackupFiles(payload.files)) {
          const file = await readBackupFile(root, cid)
          if (!file) {
            counts.missing += 1
            continue
          }
          const outcome = await uploadBackupFile(cid, file).catch(
            () => 'failed' as const
          )
          counts[outcome] += 1
        }
        addToast(
          t('profile.backup.toast.restoredLocal', {
            restored: restored.entriesVerified || 0,
            rejected: restored.entriesRejected || 0,
          }),
          restored.entriesRejected ? 'info' : 'success'
        )
        addToast(
          t('profile.backup.toast.restoredFiles', {
            restored: counts.restored,
            present: counts.present,
            rejected: counts.rejected + counts.failed,
            missing: counts.missing,
          }),
          counts.rejected || counts.failed ? 'error' : 'success'
        )
      } catch (err: unknown) {
        addToast(
          getErrorMessage(err, t('profile.backup.error.importFailed')),
          'error'
        )
      } finally {
        setAction(null)
      }
    },
    [addToast, requireBackend, requireWallet, restorePayload, t]
  )

  const importLocalBackup = useCallback(
    (options: ImportLocalBackupOptions = {}) => {
      const currentWallet = requireWallet()
      if (!currentWallet || !requireBackend()) return

      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.txt'
      input.onchange = event => {
        const file = (event.target as HTMLInputElement).files?.[0]
        if (!file) return

        const reader = new FileReader()
        reader.onload = async () => {
          const seed = await useUserStore.getState().unlockSeed()
          if (!seed) return
          setAction('import')
          try {
            const payload = decryptAccountBackup(
              String(reader.result || ''),
              seed
            ) as AccountBackupPayload
            const restored = await restorePayload(payload, {
              requestConfirm: options.requestConfirm,
            })
            if (restored) {
              addToast(
                t('profile.backup.toast.restoredLocal', {
                  restored: restored.entriesVerified || 0,
                  rejected: restored.entriesRejected || 0,
                }),
                restored.entriesRejected ? 'info' : 'success'
              )
            }
          } catch (err: unknown) {
            addToast(
              getErrorMessage(err, t('profile.backup.error.importFailed')),
              'error'
            )
          } finally {
            setAction(null)
          }
        }
        reader.readAsText(file)
      }
      input.click()
    },
    [addToast, requireBackend, requireWallet, restorePayload, t]
  )

  return {
    action,
    busy: action !== null,
    exportLocalBackup,
    importLocalBackup,
    exportDirectoryBackup,
    importDirectoryBackup,
    directorySupported,
    hasBackend,
  }
}
