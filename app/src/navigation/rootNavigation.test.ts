import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getRootBackAction,
  getRootTabFromPathname,
  getRootTabPath,
  getTabPressAction,
  isConnectPath,
  isLoginPath,
} from './rootNavigation'

test('web root tabs use singular paths', () => {
  assert.equal(getRootTabPath('chat'), '/chat')
  assert.equal(getRootTabPath('files'), '/file')
  assert.equal(getRootTabPath('explore'), '/explore')
  assert.equal(getRootTabPath('node'), '/me')
  assert.equal(getRootTabFromPathname('/chat'), 'chat')
  assert.equal(getRootTabFromPathname('/file'), 'files')
  assert.equal(getRootTabFromPathname('/explore'), 'explore')
  assert.equal(getRootTabFromPathname('/transfer'), 'node')
  assert.equal(getRootTabFromPathname('/me'), 'node')
  assert.equal(getRootTabFromPathname('/'), 'chat')
})

test('a product without chat opens its default tab for /chat', () => {
  assert.equal(getRootTabFromPathname('/chat', 'files', false), 'files')
  assert.equal(getRootTabFromPathname('/chat/', 'files', false), 'files')
  assert.equal(getRootTabFromPathname('/explore', 'files', false), 'explore')
})

test('connect and login pages live under the Me tab', () => {
  for (const path of ['/connect', '/connect/', '/login', '/login/']) {
    assert.equal(getRootTabFromPathname(path), 'node')
  }
  assert.equal(getRootTabFromPathname('/me/'), 'node')
  assert.equal(isConnectPath('/connect/'), true)
  assert.equal(isConnectPath('/me'), false)
  assert.equal(isLoginPath('/login'), true)
  assert.equal(isLoginPath('/connect/'), false)
})

test('root tabs scroll to top on reselection and switch cleanly', () => {
  assert.equal(getTabPressAction('chat', 'chat'), 'scrollTop')
  assert.equal(getTabPressAction('chat', 'explore'), 'switch')
  assert.equal(getTabPressAction('files', 'node'), 'switch')
})

test('back action closes overlays and discover child routes before exiting', () => {
  const base = {
    activeTab: 'chat' as const,
    downloadModalOpen: true,
    languageModalOpen: true,
    discoverRoute: 'home' as const,
  }
  assert.equal(getRootBackAction(base), 'closeLanguage')
  assert.equal(
    getRootBackAction({ ...base, languageModalOpen: false }),
    'closeReceive'
  )
  assert.equal(
    getRootBackAction({
      ...base,
      activeTab: 'explore',
      downloadModalOpen: false,
      languageModalOpen: false,
      discoverRoute: 'send',
    }),
    'closeDiscoverChild'
  )
  assert.equal(
    getRootBackAction({
      ...base,
      activeTab: 'files',
      downloadModalOpen: false,
      filesLibraryOpen: true,
      languageModalOpen: false,
    }),
    'closeFilesLibrary'
  )
  assert.equal(
    getRootBackAction({
      ...base,
      activeTab: 'files',
      downloadModalOpen: false,
      languageModalOpen: false,
    }),
    'exit'
  )
})

test('transfer child page closes before returning from Me', () => {
  assert.equal(
    getRootBackAction({
      activeTab: 'node',
      downloadModalOpen: false,
      languageModalOpen: false,
      transfersOpen: true,
      discoverRoute: 'home',
    }),
    'closeTransfers'
  )
})

test('node status page closes before returning from Me', () => {
  assert.equal(
    getRootBackAction({
      activeTab: 'node',
      downloadModalOpen: false,
      languageModalOpen: false,
      nodeStatusOpen: true,
      discoverRoute: 'home',
    }),
    'closeNodeStatus'
  )
})

test('sign-in page closes before returning to the page that opened it', () => {
  assert.equal(
    getRootBackAction({
      activeTab: 'node',
      downloadModalOpen: false,
      languageModalOpen: false,
      loginOpen: true,
      discoverRoute: 'home',
    }),
    'closeLogin'
  )
})
