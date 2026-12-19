import { createFileRoute } from '@tanstack/react-router'

import { translateMessage } from '~/lib/i18n'

export const Route = createFileRoute('/send/')({
  ssr: false,
  head: () => ({
    meta: [
      { title: translateMessage('send.meta.title') },
      {
        name: 'description',
        content: translateMessage('send.meta.desc'),
      },
    ],
  }),
})
