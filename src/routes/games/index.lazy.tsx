import { createLazyFileRoute } from '@tanstack/react-router'

import GamesPage from '~/features/games/GamesPage'

export const Route = createLazyFileRoute('/games/')({
  component: GamesPage,
})
