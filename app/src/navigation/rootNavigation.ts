export type RootTab = 'chat' | 'files' | 'explore' | 'node'

const WEB_TAB_PATHS = {
  chat: '/chat',
  files: '/file',
  explore: '/explore',
  node: '/me',
} as const

/** Web-only child pages of the Me tab. */
export const CONNECT_PATH = '/connect/'
export const LOGIN_PATH = '/login/'

export function normalizeWebPath(pathname: string) {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

export function isConnectPath(pathname: string) {
  return normalizeWebPath(pathname) === '/connect'
}

export function isLoginPath(pathname: string) {
  return normalizeWebPath(pathname) === '/login'
}

export function getRootTabPath(tab: RootTab) {
  return WEB_TAB_PATHS[tab]
}

export function getRootTabFromPathname(
  pathname: string,
  fallback: RootTab = 'chat',
  chatEnabled = true
): RootTab {
  pathname = normalizeWebPath(pathname)
  if (pathname === '/connect' || pathname === '/login') return 'node'
  if (pathname === WEB_TAB_PATHS.files) return 'files'
  if (pathname === WEB_TAB_PATHS.explore) return 'explore'
  if (pathname === WEB_TAB_PATHS.node || pathname === '/transfer') return 'node'
  if (chatEnabled && pathname === WEB_TAB_PATHS.chat) return 'chat'
  return fallback
}

export type TabPressAction = 'scrollTop' | 'switch'
export type RootBackAction =
  | 'closeLanguage'
  | 'closeReceive'
  | 'closeFilesLibrary'
  | 'closeDiscoverChild'
  | 'closeTransfers'
  | 'closeNodeStatus'
  | 'closeLogin'
  | 'exit'

export function getTabPressAction(
  activeTab: RootTab,
  nextTab: RootTab
): TabPressAction {
  return activeTab === nextTab ? 'scrollTop' : 'switch'
}

export function getRootBackAction(input: {
  activeTab: RootTab
  downloadModalOpen: boolean
  transfersOpen?: boolean
  nodeStatusOpen?: boolean
  loginOpen?: boolean
  filesLibraryOpen?: boolean
  languageModalOpen: boolean
  discoverRoute: 'home' | 'send' | 'games'
}): RootBackAction {
  if (input.languageModalOpen) return 'closeLanguage'
  if (input.downloadModalOpen) return 'closeReceive'
  if (input.transfersOpen) return 'closeTransfers'
  if (input.loginOpen) return 'closeLogin'
  if (input.nodeStatusOpen) return 'closeNodeStatus'
  if (input.filesLibraryOpen) return 'closeFilesLibrary'
  if (input.activeTab === 'explore' && input.discoverRoute !== 'home') {
    return 'closeDiscoverChild'
  }
  return 'exit'
}
