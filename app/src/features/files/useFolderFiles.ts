import { useEffect, useState } from 'react'
import type { FolderFile, MostBoxMobileCore } from '../../mobileCore/types'

type FolderFilesResult = {
  key: string
  files: FolderFile[] | null
  error: unknown
}

export type FolderFilesState =
  | { status: 'idle' | 'checking' | 'file' }
  | { status: 'error'; error: unknown }
  | { status: 'folder'; files: FolderFile[] }

/** Reads what a link contains. An empty link means there is nothing to read. */
export function useFolderFiles(
  core: Pick<MostBoxMobileCore, 'inspectLink'>,
  link: string
) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<FolderFilesResult | null>(null)
  const key = link ? `${attempt}:${link}` : ''

  useEffect(() => {
    if (!key || !core.inspectLink) return
    let active = true
    core.inspectLink({ link }).then(
      files => {
        if (active) setResult({ key, files, error: null })
      },
      error => {
        if (active) setResult({ key, files: null, error })
      }
    )
    return () => {
      active = false
      // Opening the same link again must read the list again.
      setResult(null)
    }
  }, [core, key, link])

  let state: FolderFilesState
  if (!key) state = { status: 'idle' }
  else if (result?.key !== key) state = { status: 'checking' }
  else if (result.error) state = { status: 'error', error: result.error }
  else if (result.files) state = { status: 'folder', files: result.files }
  else state = { status: 'file' }

  return { state, retry: () => setAttempt(value => value + 1) }
}
