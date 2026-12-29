import * as FileSystem from 'expo-file-system/legacy'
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
import { normalizeBootstrap } from './bootstrap'
import { normalizeRelayPublicKey } from './relay'

const STATE_FILE = 'mostbox-remote-state.json'

type PersistedState = {
  identity?: Partial<MobileIdentity> | null
  guestMerges?: GuestMerge[]
  nodes?: Partial<StoredRemoteNode>[]
  bootstrap?: string[]
  relayPublicKey?: string
}

function stateUri() {
  const base = FileSystem.documentDirectory || FileSystem.cacheDirectory
  return base ? `${base.replace(/\/$/, '')}/${STATE_FILE}` : ''
}

async function readFile(uri: string): Promise<PersistedState | null> {
  const info = await FileSystem.getInfoAsync(uri)
  if (!info.exists) return null
  const parsed: unknown = JSON.parse(await FileSystem.readAsStringAsync(uri))
  if (!parsed || typeof parsed !== 'object')
    throw new Error('Saved app state is not an object')
  return parsed as PersistedState
}

/** Rejects when there is saved state that cannot be read. */
async function readSavedState(): Promise<PersistedState> {
  const uri = stateUri()
  if (!uri) return {}
  try {
    const state = await readFile(uri)
    if (state) return state
  } catch (error) {
    const state = await readFile(`${uri}.new`).catch(() => null)
    if (state) return state
    throw error
  }
  // Stopped while the new file was replacing the old one.
  return (await readFile(`${uri}.new`).catch(() => null)) || {}
}

function readState(): Promise<PersistedState> {
  return readSavedState().catch(() => ({}))
}

let writeQueue: Promise<void> = Promise.resolve()

/**
 * One write at a time, and a kill never leaves half a file: a guest's key
 * exists nowhere else.
 */
function updateState(change: Partial<PersistedState>) {
  const write = writeQueue.then(async () => {
    const uri = stateUri()
    if (!uri) return
    const next = { ...(await readState()), ...change }
    await FileSystem.writeAsStringAsync(`${uri}.new`, JSON.stringify(next))
    await FileSystem.moveAsync({ from: `${uri}.new`, to: uri })
  })
  writeQueue = write.catch(() => {})
  return write
}

export async function loadStoredIdentity(): Promise<StoredIdentity> {
  try {
    return readStoredIdentity((await readSavedState()).identity)
  } catch {
    // There was an identity, or there may have been: do not replace it.
    return { identity: null, loginExpired: true }
  }
}

export async function loadGuestMerges() {
  return normalizeGuestMerges((await readState()).guestMerges)
}

/** Both in one write: a guest's key is never gone before its approval. */
export function saveAccount(
  identity: MobileIdentity | null,
  guestMerges: GuestMerge[]
) {
  return updateState({ identity, guestMerges })
}

export async function loadRemoteNodes() {
  const nodes = (await readState()).nodes
  return normalizeRemoteNodes(Array.isArray(nodes) ? nodes : [])
}

export async function saveRemoteNodes(nodes: StoredRemoteNode[]) {
  await updateState({ nodes: normalizeRemoteNodes(nodes) })
}

/** DHT bootstrap for the built-in node; empty means the upstream default. */
export async function loadBootstrap() {
  return normalizeBootstrap((await readState()).bootstrap)
}

export async function saveBootstrap(bootstrap: string[]) {
  await updateState({ bootstrap: normalizeBootstrap(bootstrap) })
}

/** Blind relay of the built-in node; empty means no relay. */
export async function loadRelayPublicKey() {
  return normalizeRelayPublicKey((await readState()).relayPublicKey)
}

export async function saveRelayPublicKey(relayPublicKey: string) {
  await updateState({
    relayPublicKey: normalizeRelayPublicKey(relayPublicKey),
  })
}
