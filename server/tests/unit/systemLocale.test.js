import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { resolveSystemLocale } from '../../src/core/systemLocale.js'

describe('resolveSystemLocale', () => {
  const cases = [
    [['en-US'], 'en'],
    [['zh-CN'], 'zh-CN'],
    [['zh'], 'zh-CN'],
    [['zh_CN_#Hans'], 'zh-CN'],
    [['zh-Hans-HK'], 'zh-CN'],
    [['zh-Hant'], 'zh-TW'],
    [['zh-HK'], 'zh-TW'],
    [['zh_TW_#Hant'], 'zh-TW'],
    [['ja-JP', 'zh-TW', 'en'], 'zh-TW'],
    [['de-DE', 'en-GB', 'zh-CN'], 'en'],
    [['fr-FR'], 'en'],
    [[undefined, ''], 'en'],
    [undefined, 'en'],
  ]
  for (const [tags, expected] of cases) {
    it(`${JSON.stringify(tags)} -> ${expected}`, () => {
      assert.equal(resolveSystemLocale(tags), expected)
    })
  }
})
