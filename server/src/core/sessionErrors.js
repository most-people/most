// Recognizes Hypercore session errors the engine recovers from, and bounds a
// promise by a timeout.

export function isClosedSessionError(err) {
  if (!err || typeof err !== 'object') return false
  const code = String(err.code || '')
  const message = String(err.message || '')
  return (
    code === 'SESSION_CLOSED' ||
    message.includes('SESSION_CLOSED') ||
    message.includes('closed session')
  )
}

export function isReadOnlySessionError(err) {
  if (!err || typeof err !== 'object') return false
  const code = String(err.code || '')
  const message = String(err.message || '').toLowerCase()
  return (
    code === 'SESSION_NOT_WRITABLE' ||
    message.includes('session_not_writable') ||
    message.includes('readonly core') ||
    message.includes('not writable')
  )
}

export function isRecoverableChannelAppendError(err) {
  return isClosedSessionError(err) || isReadOnlySessionError(err)
}

export function isPublishWriteTimeoutError(err) {
  return err?.code === 'PUBLISH_WRITE_TIMEOUT'
}

export function isRecoverablePublishWriteError(err) {
  return isClosedSessionError(err) || isPublishWriteTimeoutError(err)
}

export function createPublishWriteTimeoutError(driveKey) {
  const err = new Error(`Publish write timed out while writing ${driveKey}`)
  err.code = 'PUBLISH_WRITE_TIMEOUT'
  return err
}

export function withTimeout(
  promise,
  timeoutMs,
  message,
  code = 'OPERATION_TIMEOUT'
) {
  const timeout = Number(timeoutMs)
  if (!Number.isFinite(timeout) || timeout <= 0) {
    return promise
  }

  promise.catch(() => {})
  let timeoutId
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const err = new Error(message)
      err.code = code
      reject(err)
    }, timeout)
    timeoutId.unref?.()
  })

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId)
  })
}
