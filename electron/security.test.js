import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  isAllowedExternalHost,
  isSafeExternalUrl,
  isTrustedAppUrl,
  isReportMailUrl,
} from './security.js'

describe('desktop URL security', () => {
  it('trusts only the local MostBox app origin', () => {
    assert.equal(isTrustedAppUrl('http://localhost:1976/file/'), true)
    assert.equal(isTrustedAppUrl('http://127.0.0.1:1976/admin/'), true)
    assert.equal(isTrustedAppUrl('http://[::1]:1976/chat/'), true)
    assert.equal(isTrustedAppUrl('http://localhost:3000/file/'), false)
    assert.equal(isTrustedAppUrl('https://localhost:1976/file/'), false)
    assert.equal(isTrustedAppUrl('http://localhost.evil.test:1976/'), false)
  })

  it('allows only credential-free HTTPS external URLs', () => {
    assert.equal(isSafeExternalUrl('https://most.box/download/'), true)
    assert.equal(isSafeExternalUrl('http://most.box/download/'), false)
    assert.equal(isSafeExternalUrl('custom-scheme://payload'), false)
    assert.equal(isSafeExternalUrl('https://user:pass@most.box/'), false)
  })

  it('opens email links to the report address only', () => {
    assert.equal(isReportMailUrl('mailto:dev@most.box?subject=a&body=b'), true)
    for (const url of [
      'mailto:other@most.box?subject=a',
      'mailto:dev@most.box,other@evil.test?subject=a',
      'mailto:dev@most.box?cc=other@evil.test',
      'mailto:dev@most.box?attach=C:/secret.txt',
      'https://most.box/',
      'file:///C:/secret.txt',
    ]) {
      assert.equal(isReportMailUrl(url), false, url)
    }
  })

  it('matches external hosts exactly', () => {
    const allowedHosts = new Set(['download.most.box', 'github.com'])
    assert.equal(
      isAllowedExternalHost(
        'https://download.most.box/releases/x',
        allowedHosts
      ),
      true
    )
    assert.equal(
      isAllowedExternalHost(
        'https://github.com/most-people/most',
        allowedHosts
      ),
      true
    )
    assert.equal(
      isAllowedExternalHost(
        'https://github.com.evil.test/payload',
        allowedHosts
      ),
      false
    )
  })
})
