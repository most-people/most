// A Hyperswarm discovery refresh() made while a query is in flight returns
// that query instead of starting a new one. On the public DHT an announce
// query takes 5–7 s, longer than the first scheduled re-lookup (5 s), so that
// re-lookup found nothing new (2026-12-07, real network). Waiting for the
// query in flight and then refreshing again makes each call start a lookup
// of its own. Shared by the desktop engine and the mobile core, so this file
// imports no packages.
export function freshLookup(discovery) {
  if (typeof discovery?.refresh !== 'function') return
  Promise.resolve(discovery.refresh())
    .then(() => discovery.refresh())
    .catch(() => {})
}
