import type { MessageKey } from '../../i18n/messages'
import type { ConnectionPath } from '../../mobileCore/types'

const PATH_ORDER: ConnectionPath[] = [
  'open',
  'lan',
  'holepunch',
  'direct',
  'relay',
  'unknown',
]

const PATH_LABELS: Record<ConnectionPath, MessageKey> = {
  open: 'node.path.open',
  lan: 'node.path.lan',
  holepunch: 'node.path.holepunch',
  direct: 'node.path.direct',
  relay: 'node.path.relay',
  unknown: 'node.path.unknown',
}

/** Non-zero paths in a fixed order, e.g. [{ key: 'node.path.lan', count: 2 }]. */
export function connectionPathEntries(
  paths: Partial<Record<ConnectionPath, number>> | undefined
): { key: MessageKey; count: number }[] {
  if (!paths) return []
  return PATH_ORDER.filter(path => (paths[path] || 0) > 0).map(path => ({
    key: PATH_LABELS[path],
    count: paths[path] || 0,
  }))
}
