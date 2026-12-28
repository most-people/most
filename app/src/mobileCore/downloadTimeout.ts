import type { DownloadLinkInput } from './types'

/** A folder is one request; it gets this much time for each chosen file. */
export function getDownloadTimeout(input: DownloadLinkInput) {
  const files = Math.max(1, input.selectedFiles?.length || 0)
  return Math.min(files * 15 * 60_000, 24 * 60 * 60_000)
}
