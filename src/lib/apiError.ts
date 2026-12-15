import { getApiErrorMessage as getRawApiErrorMessage } from '~server/src/utils/api'
import { readStoredLocale, translateMessage } from '~/lib/i18n'

// Requests that never got a response carry no server message; show a
// localized one instead of ky's English error text.
export async function getApiErrorMessage(err: unknown, fallback: string) {
  const name = err instanceof Error ? err.name : ''
  if (name === 'NetworkError') {
    return translateMessage('common.error.network', readStoredLocale())
  }
  if (name === 'TimeoutError') {
    return translateMessage('common.error.timeout', readStoredLocale())
  }
  return getRawApiErrorMessage(err, fallback)
}
