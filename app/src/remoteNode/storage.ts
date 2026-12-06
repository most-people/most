import * as FileSystem from 'expo-file-system/legacy'
import type { MobileIdentity } from '../mobileCore/types'
import { MOBILE_IDENTITY_VERSION, isUsableDevice } from './identity'
import {
  normalizeRemoteNodes,
  type StoredRemoteNode,
} from './connectionHistory'
import { normalizeBootstrap } from './bootstrap'
import { normalizeRelayPublicKey } from './relay'

const STATE_FILE = 'mostbox-remote-state.json'

type PersistedState = {
  identity?: Partial<MobileIdentity> | null
  nodes?: Partial<StoredRemoteNode>[]
  bootstrap?: string[]
  relayPublicKey?: string
}

function stateUri() {
  const base = FileSystem.documentDirectory || FileSystem.cacheDirectory
  return base ? `${base.replace(/\/$/, '')}/${STATE_FILE}` : ''
}

async function readState(): Promise<PersistedState> {
  const uri = stateUri()
  if (!uri) return {}
  try {
    const info = await FileSystem.getInfoAsync(uri)
    if (!info.exists) return {}
    const value = await FileSystem.readAsStringAsync(uri)
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object'
      ? (parsed as PersistedState)
      : {}
  } catch {
    return {}
  }
}

async function writeState(next: PersistedState) {
  const uri = stateUri()
  if (!uri) return
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(next))
}

function normalizeIdentity(value: PersistedState['identity']) {
  if (
    value?.version !== MOBILE_IDENTITY_VERSION ||
    !value?.username ||
    !value.address ||
    !/^0x[0-9a-f]{40}$/i.test(value.address) ||
    !/^0x[0-9a-f]{64}$/.test(value.syncKey || '') ||
    !isUsableDevice(value.device)
  ) {
    return null
  }
  return value as MobileIdentity
}

export async function loadMobileIdentity() {
  return normalizeIdentity((await readState()).identity)
}

export async function saveMobileIdentity(identity: MobileIdentity | null) {
  const state = await readState()
  await writeState({ ...state, identity })
}

export async function loadRemoteNodes() {
  const nodes = (await readState()).nodes
  return normalizeRemoteNodes(Array.isArray(nodes) ? nodes : [])
}

export async function saveRemoteNodes(nodes: StoredRemoteNode[]) {
  const state = await readState()
  await writeState({ ...state, nodes: normalizeRemoteNodes(nodes) })
}

/** DHT bootstrap for the built-in node; empty means the upstream default. */
export async function loadBootstrap() {
  return normalizeBootstrap((await readState()).bootstrap)
}

export async function saveBootstrap(bootstrap: string[]) {
  const state = await readState()
  await writeState({ ...state, bootstrap: normalizeBootstrap(bootstrap) })
}

/** Blind relay of the built-in node; empty means no relay. */
export async function loadRelayPublicKey() {
  return normalizeRelayPublicKey((await readState()).relayPublicKey)
}

export async function saveRelayPublicKey(relayPublicKey: string) {
  const state = await readState()
  await writeState({
    ...state,
    relayPublicKey: normalizeRelayPublicKey(relayPublicKey),
  })
}
