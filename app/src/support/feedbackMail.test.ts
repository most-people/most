import { test } from 'node:test'
import assert from 'node:assert/strict'

import type { MobileTransfer } from '../mobileCore/types'
import { buildFeedbackReport } from './feedbackMail'

const base = {
  appName: 'MostBox',
  version: '1.2.3',
  system: 'android 15',
  node: 'built-in' as const,
  prompt: 'What went wrong?',
}

test('describes a failed transfer without its file, link or raw error', () => {
  const transfer: MobileTransfer = {
    id: '1',
    kind: 'download',
    status: 'failed',
    fileName: 'secret plan.pdf',
    cid: 'bafysecret',
    link: 'most://bafysecret?filename=secret%20plan.pdf',
    progress: 41.6,
    totalBytes: 2048,
    message: 'ENOSPC: write /data/user/0/secret plan.pdf',
  }
  const { subject, body } = buildFeedbackReport({ ...base, transfer })

  assert.match(body, /^What went wrong\?\n/)
  assert.match(body, /App: MostBox 1\.2\.3\nSystem: android 15\nNode: built-in/)
  assert.match(body, /Step: download failed, 42%\nError: .+\nSize: 2048 bytes$/)
  assert.doesNotMatch(subject + body, /secret|\/data/)
})

test('names the missing seed as the reason', () => {
  const { body } = buildFeedbackReport({
    ...base,
    transfer: {
      id: '1',
      kind: 'download',
      status: 'failed',
      fileName: 'a',
      progress: 0,
      message: 'No online seed was found for this CID',
    },
  })
  assert.match(body, /Error: No online seed/)
})

test('reports a general problem without a transfer', () => {
  const { subject, body } = buildFeedbackReport(base)
  assert.equal(subject, 'MostBox feedback')
  assert.doesNotMatch(body, /Step:|Error:/)
})
