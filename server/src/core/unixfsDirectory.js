// 桌面引擎与移动核心共用：同一个文件夹在两端得到相同的目录 CID。
// 导入器由调用方传入，因为 app/ 之外的共用文件不能引用第三方包。

function normalizeDirectoryEntryPath(inputPath) {
  const rawPath = String(inputPath || '')
    .replace(/\\/g, '/')
    .trim()
  if (!rawPath) {
    throw new Error('Collection path is required')
  }
  if (rawPath.startsWith('/') || /^[a-zA-Z]:\//.test(rawPath)) {
    throw new Error(`Absolute collection paths are not allowed: ${rawPath}`)
  }

  const parts = []
  for (const part of rawPath.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      throw new Error(`Path traversal detected: ${rawPath}`)
    }
    parts.push(part)
  }

  if (parts.length === 0) {
    throw new Error('Collection path is required')
  }

  return parts.join('/')
}

function getRootPath(paths) {
  const first = paths[0]?.split('/')[0] || ''
  if (first && paths.every(item => item.split('/')[0] === first)) {
    return first
  }
  return ''
}

function stripRootPath(entryPath, rootPath) {
  return entryPath === rootPath ? '' : entryPath.slice(rootPath.length + 1)
}

/**
 * 计算文件夹的 UnixFS 目录 CID，并返回全部 dag-pb 块。
 * @param {Array<{ path: string, content: any }>} files
 * @param {Function} importer - ipfs-unixfs-importer 的 importer
 */
export async function buildDirectory(files, importer) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('Collection files are required')
  }

  const normalizedFiles = files
    .map(file => {
      const normalizedPath = normalizeDirectoryEntryPath(file?.path)
      if (!file || file.content === undefined || file.content === null) {
        throw new Error(
          `Collection file content is required: ${normalizedPath}`
        )
      }
      return {
        path: normalizedPath,
        content: file.content,
      }
    })
    .sort((left, right) => left.path.localeCompare(right.path))

  // Without wrapWithDirectory the importer's last entry is the last
  // top-level directory only, so files under other top-level names (or at
  // the top level) would be listed but not be in the CID.
  const rootPath = getRootPath(normalizedFiles.map(file => file.path))
  if (!rootPath || !normalizedFiles.every(file => file.path.includes('/'))) {
    throw new Error('Collection files must be inside one top-level folder')
  }

  const seenPaths = new Set()
  for (const file of normalizedFiles) {
    if (seenPaths.has(file.path)) {
      throw new Error(`Duplicate collection path: ${file.path}`)
    }
    seenPaths.add(file.path)
  }

  const blocks = new Map()
  const blockstore = {
    put: async (key, value) => {
      if (key.code === 0x70) {
        blocks.set(key.toString(), value)
      }
      return key
    },
    get: async key => {
      const block = blocks.get(key.toString())
      if (!block) {
        throw new Error(`Block not found: ${key}`)
      }
      return block
    },
    has: async key => blocks.has(key.toString()),
  }

  const source = normalizedFiles.map(file => ({
    path: file.path,
    content: file.content,
  }))

  const entries = []
  for await (const entry of importer(source, blockstore, {
    cidVersion: 1,
    rawLeaves: true,
    wrapWithDirectory: false,
  })) {
    entries.push(entry)
  }

  const rootEntry = entries[entries.length - 1]
  if (!rootEntry?.cid || !rootEntry.unixfs?.isDirectory()) {
    throw new Error('Failed to calculate directory CID')
  }

  const childFiles = entries
    .filter(entry => entry.path && entry.path !== rootEntry.path)
    .filter(entry => !entry.unixfs?.isDirectory?.())
    .map(entry => ({
      path: stripRootPath(entry.path, rootPath),
      cid: entry.cid.toString(),
      size: Number(entry.unixfs?.fileSize?.()) || Number(entry.size) || 0,
    }))

  return {
    cid: rootEntry.cid,
    rootPath,
    size: Number(rootEntry.size) || 0,
    totalSize: childFiles.reduce((sum, file) => sum + file.size, 0),
    files: childFiles,
    blocks,
  }
}
