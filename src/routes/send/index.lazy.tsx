import { createLazyFileRoute } from '@tanstack/react-router'

import SendPage from '~/features/send/SendPage'

export const Route = createLazyFileRoute('/send/')({
  component: SendPage,
})
