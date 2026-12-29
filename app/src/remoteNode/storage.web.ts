import type { GuestMerge, MobileIdentity } from '../mobileCore/types'
import {
  normalizeGuestMerges,
  readStoredIdentity,
  type StoredIdentity,
} from './identity'
import {
  normalizeRemoteNodes,
  type StoredRemoteNode,
} from './connectionHistory'

const IDENTITY_KEY = 'mostbox.mobile.identity.v1'
const GUEST_MERGES_KEY = 'mostbox.mobile.guest-merges.v1'
const REMOTE_NODES_KEY = 'mostbox.mobile.remote-nodes.v1'

function readJson<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const value = localStorage.getItem(key)
    return value ? (JSON.parse(value) as T) : null
  } catch {
    return null
  }
}

export async function loadStoredIdentity(): Promise<StoredIdentity> {
  if (typeof localStorage === 'undefined') return readStoredIdentity(null)
  let saved: string | null = null
  try {
    saved = localStorage.getItem(IDENTITY_KEY)
    return readStoredIdentity(saved ? JSON.parse(saved) : null)
  } catch {
    // There was an identity, or there may have been: do not replace it.
    return { identity: null, loginExpired: true }
  }
}

export async function loadGuestMerges() {
  return normalizeGuestMerges(readJson(GUEST_MERGES_KEY))
}

/** The approvals first: a guest's key is never gone before its approval. */
export async function saveAccount(
  identity: MobileIdentity | null,
  guestMerges: GuestMerge[]
) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(GUEST_MERGES_KEY, JSON.stringify(guestMerges))
  if (identity) localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity))
  else localStorage.removeItem(IDENTITY_KEY)
}

export async function loadRemoteNodes() {
  const nodes = readJson<Partial<StoredRemoteNode>[]>(REMOTE_NODES_KEY)
  return normalizeRemoteNodes(Array.isArray(nodes) ? nodes : [])
}

export async function saveRemoteNodes(nodes: StoredRemoteNode[]) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(
    REMOTE_NODES_KEY,
    JSON.stringify(normalizeRemoteNodes(nodes))
  )
}
