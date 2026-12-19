// One-tap node invite links: /connect/#node=<url>&invite=<code>[&to=<path>].
// The values sit in the fragment, which browsers never send to a server, so
// the invite stays out of access logs and Referer headers. The connect page
// removes the fragment from the address bar before connecting.

export interface NodeInviteLink {
  node: string
  invite: string
  /** Same-site path to open after connecting; '/' when none was given. */
  to: string
}

/** A same-site path only: no scheme, host or protocol-relative URL. */
function safePath(value: string | null) {
  if (!value || !value.startsWith('/')) return '/'
  if (value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}

export function parseNodeInviteHash(hash: string): NodeInviteLink | null {
  const text = hash.startsWith('#') ? hash.slice(1) : hash
  if (!text) return null
  const params = new URLSearchParams(text)
  const node = (params.get('node') || '').trim()
  if (!node) return null
  return {
    node,
    invite: (params.get('invite') || '').trim(),
    to: safePath(params.get('to')),
  }
}

function isLoopbackHost(hostname: string) {
  const host = hostname.toLowerCase()
  return (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('127.')
  )
}

/**
 * Where a friend should open the link: this page's site when it is reachable
 * from elsewhere, otherwise the node itself (nodes serve the web app).
 */
export function nodeInviteBase(pageOrigin: string, nodeUrl: string) {
  try {
    const page = new URL(pageOrigin)
    if (/^https?:$/.test(page.protocol) && !isLoopbackHost(page.hostname)) {
      return page.origin
    }
  } catch {}
  return nodeUrl.replace(/\/+$/, '')
}

export function buildNodeInviteLink(input: {
  base: string
  node: string
  invite: string
  to?: string
}) {
  const params = new URLSearchParams()
  params.set('node', input.node)
  if (input.invite) params.set('invite', input.invite)
  const to = safePath(input.to ?? null)
  if (to !== '/') params.set('to', to)
  return `${input.base.replace(/\/+$/, '')}/connect/#${params.toString()}`
}
