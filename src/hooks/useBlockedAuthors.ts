import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getChatBlockedStorageKey,
  readStoredBlockedAuthors,
  storeBlockedAuthor,
} from '~/lib/chatBlocked.js'

/** The people this account hides on this device, kept in step across tabs. */
export function useBlockedAuthors(address?: string) {
  const storageKey = useMemo(() => getChatBlockedStorageKey(address), [address])
  const [blockedAuthors, setBlockedAuthors] = useState<Record<string, string>>(
    () => readStoredBlockedAuthors(storageKey)
  )

  useEffect(() => {
    const load = () => setBlockedAuthors(readStoredBlockedAuthors(storageKey))
    load()
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) load()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storageKey])

  const setAuthorBlocked = useCallback(
    (author: string, name: string, blocked: boolean) =>
      setBlockedAuthors(storeBlockedAuthor(storageKey, author, name, blocked)),
    [storageKey]
  )

  return { blockedAuthors, setAuthorBlocked }
}
