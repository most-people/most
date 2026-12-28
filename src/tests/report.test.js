import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { isReportMailUrl } from '../../electron/security.js'
import {
  buildChatReport,
  buildCopiedMailHref,
  buildMailHref,
  toShareableAttachment,
} from '../../server/src/core/chatReport.js'
import { buildFeedbackReport } from '../lib/report.js'

const CREDENTIAL = 'a'.repeat(52)

describe('report about a person', () => {
  it('quotes the chosen messages, the reason and the note', () => {
    const report = buildChatReport({
      channel: 'lobby',
      author: '0xabc',
      authorName: '小明 & co',
      reason: 'fraud',
      messages: [
        { timestamp: 1000, content: 'line 1\nline 2 ?&#' },
        {
          timestamp: 2000,
          content: 'ignored: the link says it',
          attachment: {
            cid: 'bafy',
            fileName: 'chat-file/lobby/a b.png',
            link: 'most://bafy?filename=chat-file%2Flobby%2Fa%20b.png',
          },
        },
      ],
      note: ' asked for money ',
    })

    assert.equal(report.subject, 'MostBox report: #lobby')
    assert.equal(
      report.body,
      [
        'Channel: #lobby',
        'Reported user: 小明 & co (0xabc)',
        'Reason: Fraud or scam',
        '',
        'Messages (2):',
        '[1970-01-01T00:00:01.000Z] line 1\nline 2 ?&#',
        '[1970-01-01T00:00:02.000Z] most://bafy?filename=a%20b.png',
        '',
        'Note:',
        'asked for money',
      ].join('\n')
    )
    const href = buildMailHref(report.subject, report.body)
    assert.equal(new URL(href).pathname, 'dev@most.box')
    assert.equal(new URL(href).searchParams.get('body'), report.body)
    assert.equal(isReportMailUrl(href), true)
  })

  it('leaves the join credential of a private channel out everywhere', () => {
    const { subject, body } = buildChatReport({
      channel: CREDENTIAL,
      author: '0xabc',
      reason: 'other',
      messages: [
        { content: `join https://most.box/chat/#${CREDENTIAL.toUpperCase()}` },
        {
          attachment: {
            cid: 'bafy',
            fileName: `chat-file/${CREDENTIAL}/a.png`,
            link: `most://bafy?filename=chat-file%2F${CREDENTIAL}%2Fa.png`,
          },
        },
      ],
      note: CREDENTIAL,
    })

    const text = `${subject}\n${body}`.toLowerCase()
    assert.equal(text.includes(CREDENTIAL), false)
    assert.match(body, /Channel: private channel/)
    assert.match(body, /a\.png/)
  })

  it('asks to paste a text that is too long for a mail link', () => {
    const short = buildCopiedMailHref('s', 'short', 'paste here')
    const long = buildCopiedMailHref('s', '骗'.repeat(400), 'paste here')

    assert.equal(new URL(short).searchParams.get('body'), 'short')
    assert.equal(new URL(long).searchParams.get('body'), 'paste here')
  })
})

describe('attachment passed on outside its channel', () => {
  it('keeps the file and drops the channel from its name and link', () => {
    assert.deepEqual(
      toShareableAttachment({
        kind: 'file',
        cid: 'bafy',
        fileName: `chat-file/${CREDENTIAL}/报告.pdf`,
        link: `most://bafy?filename=chat-file%2F${CREDENTIAL}%2F1.pdf`,
        size: 3,
      }),
      {
        kind: 'file',
        cid: 'bafy',
        fileName: '报告.pdf',
        link: `most://bafy?filename=${encodeURIComponent('报告.pdf')}`,
        size: 3,
      }
    )
  })
})

describe('problem feedback', () => {
  const base = { prompt: 'What went wrong?', version: '1.2.3', system: 'UA' }

  it('describes the failure', () => {
    const { subject, body } = buildFeedbackReport({
      ...base,
      step: 'download failed',
      errorCode: 'PEER_NOT_FOUND',
      size: '2 GB',
    })

    assert.equal(subject, 'MostBox feedback: download failed')
    assert.equal(
      body,
      [
        'What went wrong?',
        '',
        '',
        '---',
        'App: MostBox 1.2.3',
        'System: UA',
        'Step: download failed',
        'Error: PEER_NOT_FOUND',
        'Size: 2 GB',
      ].join('\n')
    )
    assert.equal(isReportMailUrl(buildMailHref(subject, body)), true)
  })

  it('drops an error that is not a plain code', () => {
    const { body } = buildFeedbackReport({
      ...base,
      step: 'download failed',
      errorCode: 'open /home/me/secret.pdf',
    })
    assert.match(body, /Error: UNKNOWN/)
    assert.doesNotMatch(body, /secret/)
  })
})
