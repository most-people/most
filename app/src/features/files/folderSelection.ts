import type { FolderFile } from '../../mobileCore/types'

/** Files the node lacks; every file when it already has them all. */
export function getDefaultSelection(files: FolderFile[]) {
  const missing = files.filter(file => !file.localAvailable)
  return new Set((missing.length > 0 ? missing : files).map(file => file.path))
}

export function togglePath(selected: ReadonlySet<string>, path: string) {
  const next = new Set(selected)
  if (!next.delete(path)) next.add(path)
  return next
}

export function getSelectedFiles(
  files: FolderFile[],
  selected: ReadonlySet<string>
) {
  return files.filter(file => selected.has(file.path))
}

export function getTotalSize(files: FolderFile[]) {
  return files.reduce((sum, file) => sum + file.size, 0)
}
