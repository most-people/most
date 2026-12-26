import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { isReportMailUrl } from '../../electron/security.js'
import { buildMessageReportMailto } from '../lib/report.js'

describe('message report', () => {
  it('quotes the message in an email the desktop app is allowed to open', () => {
    const href = buildMessageReportMailto({
      channel: 'lobby',
      author: '0xabc',
      authorName: '小明 & co',
      timestamp: 1000,
      content: 'line 1\nline 2 ?&#',
      attachmentLink: 'most://bafy?filename=a.png',
    })
    const url = new URL(href)

    assert.equal(url.pathname, 'dev@most.box')
    assert.equal(url.searchParams.get('subject'), 'MostBox report: #lobby')
    assert.equal(
      url.searchParams.get('body'),
      [
        'Channel: #lobby',
        'Sender: 小明 & co (0xabc)',
        'Time: 1970-01-01T00:00:01.000Z',
        'Message: line 1\nline 2 ?&#',
        'Attachment: most://bafy?filename=a.png',
        '',
        'Reason:',
      ].join('\n')
    )
    assert.equal(isReportMailUrl(href), true)
  })

  it('leaves the join credential of a private channel out', () => {
    const credential = 'a'.repeat(52)
    const href = buildMessageReportMailto({
      channel: credential,
      author: '0xabc',
      content: 'hi',
    })

    assert.equal(href.includes(credential), false)
    assert.match(decodeURIComponent(href), /Channel: private channel/)
  })
})
