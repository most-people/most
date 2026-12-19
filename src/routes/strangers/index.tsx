import { createFileRoute } from '@tanstack/react-router'

import { translateMessage } from '~/lib/i18n'

export const Route = createFileRoute('/strangers/')({
  ssr: false,
  head: () => ({
    meta: [
      { title: translateMessage('strangers.meta.title') },
      {
        name: 'description',
        content: translateMessage('strangers.meta.desc'),
      },
    ],
  }),
})
