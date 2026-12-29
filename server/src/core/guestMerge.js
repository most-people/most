// Guest identities (docs/data-custody-design.md §3): a guest that signs in to
// an account hands it everything the guest has on a node. The guest's key
// signs this text once, so the approval names one account and is useless to
// anyone else, and the guest's key can be deleted before every node is done.
const GUEST_MERGE_DOMAIN = 'most-box-guest-merge-v1'

/** Text the guest signs (EIP-191) to hand its node data to `account`. */
export function buildGuestMergeMessage(guest, account) {
  return [
    GUEST_MERGE_DOMAIN,
    String(guest).toLowerCase(),
    String(account).toLowerCase(),
  ].join('\n')
}
