import { createFileRoute } from '@tanstack/react-router'

import { translateMessage } from '~/lib/i18n'

type ConnectSearch = {
  redirect?: string
}

export const Route = createFileRoute('/connect/')({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): ConnectSearch => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [{ title: translateMessage('connect.meta.title') }],
  }),
})
