import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getProductProfile,
  PRODUCT_PROFILE,
  resolveProductId,
  withPlatformFeatures,
} from './productProfile'

test('resolves the international and mainland product profiles', () => {
  assert.equal(resolveProductId('most'), 'most')
  assert.equal(resolveProductId('inkbox'), 'inkbox')
  assert.equal(resolveProductId('mohe'), 'inkbox')
  assert.equal(resolveProductId('墨盒'), 'inkbox')
  assert.equal(resolveProductId('unknown'), 'most')

  const most = getProductProfile('most')
  assert.equal(most.displayName, 'MostBox')
  assert.equal(most.scheme, 'most')
  assert.equal(most.features.relay, true)
  assert.equal(most.reportEmail, 'dev@most.box')

  const inkbox = getProductProfile('inkbox')
  assert.equal(inkbox.displayName, '墨盒')
  assert.equal(inkbox.androidPackage, 'most.people')
  assert.equal(inkbox.iosBundleIdentifier, 'most.people')
  assert.equal(inkbox.features.chat, false)
  assert.equal(inkbox.features.relay, false)
  assert.equal(most.features.sourceCode, true)
  assert.equal(inkbox.features.sourceCode, false)
  assert.equal(
    inkbox.legalUrls.privacy,
    'https://most-people.com/mohe/privacy/'
  )
  assert.equal(inkbox.reportEmail, 'most-people@qq.com')
})

test('every product reaches a remote node on the web, only there', () => {
  const inkbox = getProductProfile('inkbox')
  assert.equal(withPlatformFeatures(inkbox, 'web').features.remoteNode, true)
  assert.equal(withPlatformFeatures(inkbox, 'web').features.chat, false)
  for (const platform of ['android', 'ios', undefined]) {
    assert.equal(
      withPlatformFeatures(inkbox, platform).features.remoteNode,
      false
    )
  }
})

test('defaults to MostBox profile for invalid build values', () => {
  assert.equal(PRODUCT_PROFILE.id, 'most')
})
