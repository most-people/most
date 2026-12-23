import { useEffect, useRef } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'

const LOGIN_PATH = '/login/'
const CONNECT_PATH = '/connect/'

function isAccessPage(target: string) {
  return [LOGIN_PATH, CONNECT_PATH].some(
    path => target === path || target.startsWith(`${path}?`)
  )
}

/** Only same-site paths are followed afterwards; anything else goes home. */
export function safeRedirect(target: unknown) {
  if (typeof target !== 'string') return '/'
  if (!target.startsWith('/') || target.startsWith('//')) return '/'
  if (target.startsWith('/\\')) return '/'
  if (isAccessPage(target)) return '/'
  return target
}

function currentLocationHref() {
  if (typeof window === 'undefined') return '/'
  const { pathname, search, hash } = window.location
  return `${pathname}${search}${hash}`
}

function buildAccessHref(path: string, target: string) {
  const redirect = safeRedirect(target)
  if (redirect === '/') return path
  return `${path}?redirect=${encodeURIComponent(redirect)}`
}

/** The login page URL that returns to `target` (default: the current page). */
export function buildLoginHref(target = currentLocationHref()) {
  return buildAccessHref(LOGIN_PATH, target)
}

/** The connect-node page URL that returns to `target` (default: the current page). */
export function buildConnectHref(target = currentLocationHref()) {
  return buildAccessHref(CONNECT_PATH, target)
}

export type NodeAccess = 'checking' | 'ready' | 'missing'

/**
 * Sends visitors without a node to the connect page when the page opens.
 * A node that drops later does not navigate away: the page shows the problem.
 */
export function useRequireNode(): NodeAccess {
  const navigate = useNavigate()
  const hasBackend = useAppStore(s => s.hasBackend)
  const connectedOnceRef = useRef(false)
  if (hasBackend === true) connectedOnceRef.current = true

  useEffect(() => {
    if (hasBackend !== false || connectedOnceRef.current) return
    void navigate({ href: buildConnectHref(), replace: true })
  }, [hasBackend, navigate])

  if (connectedOnceRef.current) return 'ready'
  return hasBackend === null ? 'checking' : 'missing'
}

/** Sends signed-out visitors to the login page; true once a user is signed in. */
export function useRequireLogin(enabled = true) {
  const navigate = useNavigate()
  const identityReady = useUserStore(s => s.identityReady)
  const signedIn = useUserStore(s => Boolean(s.identity))

  useEffect(() => {
    if (!enabled || !identityReady || signedIn) return
    void navigate({ href: buildLoginHref(), replace: true })
  }, [enabled, identityReady, navigate, signedIn])

  return identityReady && signedIn
}
