import { createFileRoute } from '@tanstack/react-router'

import { translateMessage } from '~/lib/i18n'

type LoginSearch = {
  redirect?: string
}

export const Route = createFileRoute('/login/')({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [{ title: translateMessage('login.meta.title') }],
  }),
})
