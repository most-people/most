export function validationErrorPayload(errorCode, details = undefined) {
  return {
    errorCode,
    code: 'VALIDATION_ERROR',
    ...(details ? { details } : {}),
  }
}

export function isPublicFileDownloadPath(path) {
  return /^\/api\/files\/[^/]+\/download$/.test(path)
}

export function requiresUserAuth(path) {
  if (isPublicFileDownloadPath(path)) {
    return false
  }

  return (
    path === '/api/files' ||
    path === '/api/publish' ||
    path === '/api/download/check' ||
    path === '/api/download/tasks' ||
    path === '/api/download' ||
    path === '/api/download/cancel' ||
    path === '/api/p2p/pull' ||
    path === '/api/user/profile' ||
    path === '/api/user/sync' ||
    path === '/api/move' ||
    path === '/api/folder/rename' ||
    path === '/api/folder/share' ||
    path === '/api/folder/shares' ||
    path.startsWith('/api/collections/') ||
    path.startsWith('/api/files/') ||
    path.startsWith('/api/channels') ||
    path === '/api/strangers' ||
    path.startsWith('/api/strangers/')
  )
}

export function isAdminApi(path) {
  return (
    path.startsWith('/api/admin/') ||
    path === '/api/config' ||
    path.startsWith('/api/config/') ||
    path === '/api/display-name' ||
    path === '/api/node/config' ||
    path === '/api/node/diagnostics' ||
    path === '/api/node/holdings' ||
    path === '/api/node/policy' ||
    path === '/api/node/logs' ||
    path === '/api/shutdown' ||
    isPairAdminApi(path)
  )
}

/**
 * Pairing state is one per node: starting or cancelling a session and
 * unpairing a device are for the person at this computer. Reading the state,
 * ping, offers and dismissing offers stay open to every client.
 */
export function isPairAdminApi(path) {
  return (
    path === '/api/pair/session' || /^\/api\/pair\/devices\/[^/]+$/.test(path)
  )
}

export function isAdminAccessApi(path) {
  return path === '/api/admin/access'
}
