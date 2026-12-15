import { createLazyFileRoute } from '@tanstack/react-router'

import ConnectPage from '~/features/connect/ConnectPage'

export const Route = createLazyFileRoute('/connect/')({
  component: ConnectPage,
})
