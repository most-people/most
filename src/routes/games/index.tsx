import { createFileRoute } from '@tanstack/react-router'

import { translateMessage } from '~/lib/i18n'

export const Route = createFileRoute('/games/')({
  ssr: false,
  head: () => ({
    meta: [
      { title: translateMessage('games.meta.title') },
      {
        name: 'description',
        content: translateMessage('games.meta.desc'),
      },
    ],
  }),
})
