import { sanitizeFilename } from '../../server/src/core/fileName.js'

// Same limit as the desktop's /api/move.
const MAX_LIBRARY_NAME_LENGTH = 255

/** A name in the file library; it may have folders, as on the desktop. */
export function sanitizeLibraryName(name) {
  const text = String(name || '').trim()
  return text ? sanitizeFilename(text) : 'mostbox-file'
}

function libraryError(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}

function requireName(name) {
  const text = String(name || '').trim()
  // Only slashes and dots leave nothing to call the file.
  if (!/[^\s./\\]/.test(text) || text.length > MAX_LIBRARY_NAME_LENGTH) {
    throw libraryError('Invalid filename', 'INVALID_FILE_NAME')
  }
  return sanitizeFilename(text)
}

/**
 * Checks new names for files of the library, all or nothing. Files synced
 * from other devices may share a name already; only a new clash is refused.
 */
export function planFileMoves(files, moves) {
  const current = new Map(files.map(file => [file.cid, file.fileName]))
  const planned = new Map()
  for (const { cid, fileName } of moves) {
    if (!current.has(cid)) {
      throw libraryError('File not found', 'FILE_NOT_FOUND')
    }
    planned.set(cid, requireName(fileName))
  }
  const names = new Map()
  for (const file of files) {
    if (file.folderShare) continue
    const name = planned.get(file.cid) ?? file.fileName
    names.set(name, (names.get(name) || 0) + 1)
  }
  const changed = [...planned].filter(
    ([cid, fileName]) => current.get(cid) !== fileName
  )
  for (const [, fileName] of changed) {
    if (names.get(fileName) > 1) {
      throw libraryError(
        `A file with this name already exists: ${fileName}`,
        'FILE_NAME_CONFLICT'
      )
    }
  }
  return changed.map(([cid, fileName]) => ({ cid, fileName }))
}

/** The files a folder link would list; all of them must be on this phone. */
export function planFolderShare(files, folderPath) {
  const path = String(folderPath || '').replace(/^\/+|\/+$/g, '')
  const prefix = `${path}/`
  const inside = files.filter(
    file => !file.folderShare && file.fileName.startsWith(prefix)
  )
  if (!path || inside.length === 0) {
    throw libraryError('This folder has no files', 'FOLDER_EMPTY')
  }
  if (inside.some(file => file.accountOnly)) {
    throw libraryError(
      'Some files of this folder are not on this device',
      'FOLDER_FILES_MISSING'
    )
  }
  if (new Set(inside.map(file => file.fileName)).size !== inside.length) {
    throw libraryError(
      'Two files of this folder have the same name',
      'FILE_NAME_CONFLICT'
    )
  }
  // Receivers save the files under the link's file name, the whole path, so
  // the list itself starts at the shared folder and not at its parents.
  const name = path.split('/').pop()
  return {
    path,
    files: inside.map(file => ({
      cid: file.cid,
      path: `${name}/${file.fileName.slice(prefix.length)}`,
    })),
  }
}

export function planFolderRename(files, oldPath, newPath) {
  const prefix = `${String(oldPath || '').replace(/^\/+|\/+$/g, '')}/`
  const target = requireName(newPath)
  return planFileMoves(
    files,
    files
      .filter(file => !file.folderShare && file.fileName.startsWith(prefix))
      .map(file => ({
        cid: file.cid,
        fileName: `${target}/${file.fileName.slice(prefix.length)}`,
      }))
  )
}
