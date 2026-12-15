export const requiredStaticRoutes = [
  '/',
  '/about/',
  '/admin/',
  '/app/',
  '/file/',
  '/chat/',
  '/chat/join/',
  '/chat/join/demo/',
  '/connect/',
  '/download/',
  '/docs/',
  '/docs/mcp/',
  '/docs/api/',
  '/ping/',
  '/login/',
  '/profile/',
  '/send/',
  '/web3/',
]

export const staticShellFile = '_shell.html'

export function getStaticOutputFile(route) {
  if (route === '/') return 'index.html'
  return `${route.replace(/^\/|\/$/g, '')}/index.html`
}

export const requiredStaticEntries = requiredStaticRoutes.map(route => ({
  route,
  file: getStaticOutputFile(route),
}))
