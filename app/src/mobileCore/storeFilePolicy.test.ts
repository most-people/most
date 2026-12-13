import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  getReceivedFileName,
  isExecutableFileName,
  resolveDistribution,
} from './storeFilePolicy'

describe('store file policy', () => {
  it('treats only an explicit direct build as the full distribution', () => {
    assert.equal(resolveDistribution('direct'), 'direct')
    assert.equal(resolveDistribution(' DIRECT '), 'direct')
    assert.equal(resolveDistribution('store'), 'store')
    assert.equal(resolveDistribution(undefined), 'store')
    assert.equal(resolveDistribution('unknown'), 'store')
  })

  it('recognizes application packages and executable files', () => {
    assert.equal(isExecutableFileName('update.APK'), true)
    assert.equal(isExecutableFileName('tool.exe'), true)
    assert.equal(isExecutableFileName('install.sh'), true)
    assert.equal(isExecutableFileName('report.pdf'), false)
    assert.equal(isExecutableFileName('archive.zip'), false)
    assert.equal(isExecutableFileName('apk'), false)
    assert.equal(isExecutableFileName('.apk'), false)
    assert.equal(isExecutableFileName('bafkreicid'), false)
  })

  it('appends .1 to executable names received by a store build', () => {
    assert.equal(getReceivedFileName('update.apk', 'store'), 'update.apk.1')
    assert.equal(getReceivedFileName('Tool.EXE', 'store'), 'Tool.EXE.1')
    assert.equal(getReceivedFileName('report.pdf', 'store'), 'report.pdf')
    assert.equal(getReceivedFileName('bafkreicid', 'store'), 'bafkreicid')
  })

  it('does not append the suffix twice', () => {
    assert.equal(getReceivedFileName('update.apk.1', 'store'), 'update.apk.1')
  })

  it('keeps executable names unchanged in the direct build', () => {
    assert.equal(getReceivedFileName('update.apk', 'direct'), 'update.apk')
  })
})
