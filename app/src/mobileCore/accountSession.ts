import {
  approveGuestMerge,
  createGuestIdentity,
  renewGuestIdentity,
  type StoredIdentity,
} from '../remoteNode/identity'
import type { GuestMerge, MobileIdentity, MostBoxMobileCore } from './types'

/** Stands for the phone's built-in node in a guest's list of nodes. */
export const LOCAL_NODE = 'local'

type AccountCore = Pick<
  MostBoxMobileCore,
  'mergeGuest' | 'registerAccountSync' | 'unregisterAccountSync'
>

type AccountSessionOptions = {
  /** Off where the product has no chat: signed out then means no identity. */
  guests: boolean
  /** Nodes a new guest may already have data on. */
  guestNodes: string[]
  /** 32 secure random bytes as 0x-hex. */
  randomSecret: () => string
  /** Resolves to the guest's name for the end of its address. */
  guestName: () => Promise<(suffix: string) => string>
  loadIdentity: () => Promise<StoredIdentity>
  loadMerges: () => Promise<GuestMerge[]>
  save: (identity: MobileIdentity | null, merges: GuestMerge[]) => Promise<void>
}

/**
 * Who is using the app: an account, a guest made on this device, or nobody
 * (an account whose sign-in ran out, or a product without guests).
 *
 * Signing in as a guest first writes the account together with the guest's
 * approval to hand over its data, which also deletes the guest's key. The
 * data then moves on each node the guest used, whenever that node is next
 * connected; moving is repeatable, so a crash in between loses nothing.
 */
export class AccountSession {
  identity: MobileIdentity | null = null
  loginExpired = false
  mergeError: 'unsupported' | 'failed' | undefined
  #merges: GuestMerge[] = []
  #options: AccountSessionOptions

  constructor(options: AccountSessionOptions) {
    this.#options = options
  }

  async load() {
    const [stored, merges] = await Promise.all([
      this.#options.loadIdentity(),
      this.#options.loadMerges(),
    ])
    this.#merges = merges
    this.loginExpired = stored.loginExpired
    this.identity = stored.identity
    if (stored.identity?.guest) {
      const renewed = await renewGuestIdentity(stored.identity)
      if (renewed !== stored.identity) await this.#save(renewed, merges)
    } else if (!stored.identity && !stored.loginExpired) {
      await this.#save(await this.#newGuest(), merges)
    }
  }

  async signedIn(identity: MobileIdentity) {
    const guest = this.identity
    const merges = [...this.#merges]
    if (guest?.guest && guest.guest.nodes.length > 0) {
      merges.push(await approveGuestMerge(guest, identity.address))
    }
    await this.#save(identity, merges)
    this.loginExpired = false
  }

  /** Same account with a new certificate. */
  async updated(identity: MobileIdentity) {
    await this.#save(identity, this.#merges)
  }

  async signedOut() {
    await this.#save(await this.#newGuest(), this.#merges)
    this.loginExpired = false
    this.mergeError = undefined
  }

  /** Before a guest can leave data on a node: remember that it may. */
  async useNode(node: string) {
    const { identity } = this
    if (!identity?.guest || identity.guest.nodes.includes(node)) return
    const nodes = [...identity.guest.nodes, node]
    await this.#save(
      { ...identity, guest: { ...identity.guest, nodes } },
      this.#merges
    )
  }

  /**
   * Before the built-in node is shown: it keeps guest data without an owner,
   * so what an earlier guest promised to an account moves there first, and
   * an account signed out elsewhere does not stay open here for a guest.
   */
  async prepareLocal(core: AccountCore) {
    for (const merge of this.#merges) {
      if (!merge.nodes.includes(LOCAL_NODE)) continue
      try {
        await core.mergeGuest(merge)
        await this.#finished(merge, LOCAL_NODE)
      } catch {
        // Tried again at the next start.
      }
    }
    if (this.identity?.guest) await core.unregisterAccountSync('')
  }

  /**
   * Makes the connected node one of the account's devices, then moves what
   * guests left for the account there. A guest is not synced to anything.
   */
  async settle(core: AccountCore, node: string) {
    const { identity } = this
    this.mergeError = undefined
    if (!identity || identity.guest) return
    await core.registerAccountSync(identity).catch(() => {})
    const account = identity.address.toLowerCase()
    let mergeError: AccountSession['mergeError']
    for (const merge of this.#merges) {
      if (merge.account.toLowerCase() !== account) continue
      if (!merge.nodes.includes(node)) continue
      try {
        await core.mergeGuest(merge)
        await this.#finished(merge, node)
      } catch (error) {
        mergeError =
          (error as { code?: string })?.code === 'HTTP_404'
            ? 'unsupported'
            : 'failed'
      }
    }
    // Signed out or switched meanwhile: not about the current account.
    if (this.identity === identity) this.mergeError = mergeError
  }

  async #newGuest() {
    if (!this.#options.guests) return null
    return createGuestIdentity(this.#options.randomSecret(), {
      name: await this.#options.guestName(),
      nodes: this.#options.guestNodes,
    })
  }

  async #finished(merge: GuestMerge, node: string) {
    const merges = this.#merges
      .map(item =>
        item.guest === merge.guest
          ? { ...item, nodes: item.nodes.filter(name => name !== node) }
          : item
      )
      .filter(item => item.nodes.length > 0)
    await this.#save(this.identity, merges)
  }

  async #save(identity: MobileIdentity | null, merges: GuestMerge[]) {
    await this.#options.save(identity, merges)
    this.identity = identity
    this.#merges = merges
  }
}
