import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export const MIN_ADMIN_PASSWORD_LENGTH = 8
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000
const MAX_FAILURES = 5
const LOCKOUT_MS = 60 * 1000
const MAX_TRACKED_ADDRESSES = 1000

const hash = value => createHash('sha256').update(String(value)).digest()

/**
 * The optional administration password of a node (MOSTBOX_ADMIN_PASSWORD).
 * Returns null when it is not set. An empty or short one is an error rather
 * than "not set", so a mistake in a compose file cannot open the node.
 * Sessions live in memory only: a restart ends them all.
 */
export function createAdminPassword(password, { now = Date.now } = {}) {
  if (password === undefined || password === null) return null
  if (String(password).length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(
      `MOSTBOX_ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters; remove it to run without a password`
    )
  }

  const expected = hash(password)
  const sessions = new Map()
  const failures = new Map()

  function pruneFailures() {
    for (const [address, entry] of failures) {
      if (entry.until <= now()) failures.delete(address)
    }
    // Oldest first: Map keeps insertion order.
    while (failures.size > MAX_TRACKED_ADDRESSES) {
      failures.delete(failures.keys().next().value)
    }
  }

  const sessionKey = token => hash(token).toString('hex')

  return {
    /** @returns {{ token: string, expiresAt: number } | { retryAfterSeconds: number } | null} */
    login(input, address = '') {
      const failed = failures.get(address)
      const active = failed && failed.until > now() ? failed : null
      if (active && active.count >= MAX_FAILURES) {
        return { retryAfterSeconds: Math.ceil((active.until - now()) / 1000) }
      }
      if (
        typeof input !== 'string' ||
        !timingSafeEqual(hash(input), expected)
      ) {
        failures.delete(address)
        failures.set(address, {
          count: (active?.count || 0) + 1,
          until: now() + LOCKOUT_MS,
        })
        pruneFailures()
        return null
      }
      failures.delete(address)
      for (const [key, expiresAt] of sessions) {
        if (expiresAt <= now()) sessions.delete(key)
      }
      const token = randomBytes(32).toString('hex')
      const expiresAt = now() + ADMIN_SESSION_MS
      sessions.set(sessionKey(token), expiresAt)
      return { token, expiresAt }
    },

    verify(token) {
      if (!token) return false
      const key = sessionKey(token)
      const expiresAt = sessions.get(key)
      if (!expiresAt) return false
      if (expiresAt > now()) return true
      sessions.delete(key)
      return false
    },

    logout(token) {
      sessions.delete(sessionKey(token))
    },
  }
}
