// Which accounts on this phone a group or a held file belongs to. The node
// keeps one record per group and per CID, so two accounts can share it; each
// keeps its own settings in `accounts`, keyed as in the desktop's owner
// buckets.
//
// - An account publishes to its log only what it has here.
// - Items without an account (made signed out, or from a version that did
//   not record one) stay visible on this phone and are never published until
//   an account uses them.
import {
  DEFAULT_OWNER_BUCKET,
  getOwnerBucketKey,
} from '../../server/src/core/ownerMetadata.js'

export const LOCAL_ACCOUNT = DEFAULT_OWNER_BUCKET

/** Null when the record has no usable `accounts`, as in older versions. */
export function normalizeItemAccounts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const accounts = {}
  for (const [key, settings] of Object.entries(input)) {
    if (getOwnerBucketKey(key) !== key) continue
    accounts[key] =
      settings && typeof settings === 'object' && !Array.isArray(settings)
        ? { ...settings }
        : {}
  }
  return Object.keys(accounts).length > 0 ? accounts : null
}

/** The account's settings for the item; null when it is not for it. */
export function itemSettings(item, account) {
  return item?.accounts?.[account] || item?.accounts?.[LOCAL_ACCOUNT] || null
}

export function ownsItem(item, account) {
  return Boolean(item?.accounts?.[account])
}

/** Gives the item to `account`, taking over one without an account. */
export function claimItem(item, account) {
  item.accounts ||= {}
  if (!item.accounts[account]) {
    item.accounts[account] = item.accounts[LOCAL_ACCOUNT] || {}
    if (account !== LOCAL_ACCOUNT) delete item.accounts[LOCAL_ACCOUNT]
  }
  return item.accounts[account]
}

/** Returns true when another account still has the item. */
export function releaseItem(item, account) {
  if (item.accounts) {
    delete item.accounts[account]
    delete item.accounts[LOCAL_ACCOUNT]
  }
  return Object.keys(item.accounts || {}).length > 0
}
