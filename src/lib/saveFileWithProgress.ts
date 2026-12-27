import {
  saveFileToLocal,
  type SaveFileToLocalOptions,
  type SaveProgress,
} from '~/lib/saveLocalFile'
import { useAppStore } from '~/stores/useAppStore'

const PROGRESS_INTERVAL_MS = 200
let nextSaveId = 1

/** Saves a file to this device and shows it in the global transfer tray. */
export async function saveFileWithProgress(
  options: Omit<SaveFileToLocalOptions, 'signal' | 'onProgress'>
) {
  const { setLocalSave, removeLocalSave } = useAppStore.getState()
  const id = nextSaveId++
  const controller = new AbortController()
  let updatedAt = 0

  const onProgress = ({ loadedBytes, totalBytes }: SaveProgress) => {
    const now = Date.now()
    if (now - updatedAt < PROGRESS_INTERVAL_MS && loadedBytes !== totalBytes) {
      return
    }
    updatedAt = now
    setLocalSave({
      id,
      cid: options.cid,
      fileName: options.fileName,
      loadedBytes,
      totalBytes,
      cancel: () => controller.abort(),
    })
  }

  try {
    return await saveFileToLocal({
      ...options,
      signal: controller.signal,
      onProgress,
    })
  } finally {
    removeLocalSave(id)
  }
}
