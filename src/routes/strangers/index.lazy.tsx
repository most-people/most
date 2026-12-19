import { createLazyFileRoute } from '@tanstack/react-router'

import StrangersPage from '~/features/strangers/StrangersPage'

export const Route = createLazyFileRoute('/strangers/')({
  component: StrangersPage,
})
