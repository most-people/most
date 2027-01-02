export type PreviewKind =
  'image' | 'video' | 'audio' | 'pdf' | 'docx' | 'text' | 'unknown'

// The same types as in the desktop's src/lib/filePreview.ts, and PDF.
const EXTENSIONS: Record<Exclude<PreviewKind, 'unknown'>, string[]> = {
  image: 'jpg jpeg png gif webp svg bmp ico tiff heic heif'.split(' '),
  video: 'mp4 webm mov avi mkv flv wmv m4v mpeg 3gp'.split(' '),
  audio: 'mp3 wav ogg flac aac m4a wma opus'.split(' '),
  pdf: ['pdf'],
  docx: ['docx'],
  text: (
    'txt md csv js ts jsx tsx css scss less json xml html htm yaml yml toml ' +
    'ini cfg conf log sh bash py rb go rs java c cpp h hpp cs php sql ' +
    'graphql env gitignore dockerfile readme'
  ).split(' '),
}

const MIME_TYPES: Record<string, string> = {
  '3gp': 'video/3gpp',
  aac: 'audio/aac',
  avi: 'video/x-msvideo',
  bmp: 'image/bmp',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  flac: 'audio/flac',
  flv: 'video/x-flv',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  json: 'application/json',
  m4a: 'audio/mp4',
  m4v: 'video/x-m4v',
  md: 'text/markdown',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  mpeg: 'video/mpeg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  pdf: 'application/pdf',
  png: 'image/png',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  svg: 'image/svg+xml',
  tiff: 'image/tiff',
  txt: 'text/plain',
  wav: 'audio/wav',
  webm: 'video/webm',
  webp: 'image/webp',
  wma: 'audio/x-ms-wma',
  wmv: 'video/x-ms-wmv',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
}

const MAX_UNKNOWN_BYTES = 1024 * 1024

function getExtension(fileName: string) {
  return fileName.split('.').pop()?.toLowerCase() || ''
}

export function getMimeType(fileName: string) {
  return MIME_TYPES[getExtension(fileName)] || 'application/octet-stream'
}

export function getPreviewKind(fileName: string): PreviewKind {
  const extension = getExtension(fileName)
  for (const [kind, extensions] of Object.entries(EXTENSIONS)) {
    if (extensions.includes(extension)) return kind as PreviewKind
  }
  return 'unknown'
}

/** An unknown type may still be text, which is worth a look when small. */
export function canPreviewFile(fileName: string, size: number) {
  if (getPreviewKind(fileName) !== 'unknown') return true
  return (
    getMimeType(fileName) === 'application/octet-stream' &&
    size <= MAX_UNKNOWN_BYTES
  )
}

export function formatPlaybackTime(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const parts = [Math.floor((total % 3600) / 60), total % 60]
  if (total >= 3600) parts.unshift(Math.floor(total / 3600))
  return parts
    .map((part, index) => (index ? String(part).padStart(2, '0') : part))
    .join(':')
}
