import { useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useUserStore } from '~/stores/userStore'

const LOGIN_PATH = '/login/'

/** Only same-site paths are followed after login; anything else goes home. */
export function safeLoginRedirect(target: unknown) {
  if (typeof target !== 'string') return '/'
  if (!target.startsWith('/') || target.startsWith('//')) return '/'
  if (target.startsWith('/\\')) return '/'
  if (target === LOGIN_PATH || target.startsWith(`${LOGIN_PATH}?`)) return '/'
  return target
}

function currentLocationHref() {
  if (typeof window === 'undefined') return '/'
  const { pathname, search, hash } = window.location
  return `${pathname}${search}${hash}`
}

/** The login page URL that returns to `target` (default: the current page). */
export function buildLoginHref(target = currentLocationHref()) {
  const redirect = safeLoginRedirect(target)
  if (redirect === '/') return LOGIN_PATH
  return `${LOGIN_PATH}?redirect=${encodeURIComponent(redirect)}`
}

/** Sends signed-out visitors to the login page; true once a user is signed in. */
export function useRequireLogin() {
  const navigate = useNavigate()
  const identityReady = useUserStore(s => s.identityReady)
  const signedIn = useUserStore(s => Boolean(s.identity))

  useEffect(() => {
    if (!identityReady || signedIn) return
    void navigate({ href: buildLoginHref(), replace: true })
  }, [identityReady, navigate, signedIn])

  return identityReady && signedIn
}
