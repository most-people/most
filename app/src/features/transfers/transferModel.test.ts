import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getDownloadByteProgress,
  getNextTransferView,
  getTransferActions,
  getTransferQueueSummary,
  getTransferRuntimePolicy,
  getTransferRuntimeStatus,
} from './transferModel'
import type { MobileTransfer } from '../../mobileCore/types'

function transfer(
  status: MobileTransfer['status'],
  kind: MobileTransfer['kind'] = 'download'
): MobileTransfer {
  return {
    cid: 'bafy-test',
    fileName: 'example.pdf',
    id: `${kind}-${status}`,
    kind,
    message: '',
    progress: 10,
    status,
  }
}

test('download actions expose cancel, retry, and open only in valid states', () => {
  assert.deepEqual(getTransferActions(transfer('running'), false), {
    canCancel: true,
    canOpen: false,
    canRetry: false,
  })
  assert.deepEqual(getTransferActions(transfer('failed'), false), {
    canCancel: false,
    canOpen: false,
    canRetry: true,
  })
  assert.deepEqual(getTransferActions(transfer('completed'), true), {
    canCancel: false,
    canOpen: true,
    canRetry: false,
  })
})

test('publish transfers cannot use download cancellation', () => {
  assert.equal(
    getTransferActions(transfer('running', 'publish'), false).canCancel,
    false
  )
})

test('transfer queue summary counts active work and clamps aggregate progress', () => {
  const transfers = [
    transfer('running'),
    { ...transfer('queued'), progress: 150 },
    { ...transfer('waitingCore'), progress: -10 },
    { ...transfer('completed'), progress: 20 },
    { ...transfer('failed'), progress: 40 },
  ]

  assert.deepEqual(getTransferQueueSummary(transfers), {
    total: 5,
    active: 3,
    completed: 1,
    failed: 1,
    progress: 50,
  })
})

test('empty transfer queues report zero progress', () => {
  assert.deepEqual(getTransferQueueSummary([]), {
    total: 0,
    active: 0,
    completed: 0,
    failed: 0,
    progress: 0,
  })
})

test('download byte counts remain visible after interruption and during verification', () => {
  for (const status of ['failed', 'running', 'completed'] as const) {
    assert.deepEqual(
      getDownloadByteProgress({
        ...transfer(status),
        totalBytes: 2112 * 1048576,
        completedBytes: 1056 * 1048576,
      }),
      { completed: '1056.0 MiB', total: '2112.0 MiB' }
    )
  }
  assert.equal(getDownloadByteProgress(transfer('running')), null)
  assert.equal(
    getDownloadByteProgress({
      ...transfer('running', 'publish'),
      totalBytes: 10,
      completedBytes: 5,
    }),
    null
  )
  for (const totalBytes of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(
      getDownloadByteProgress({
        ...transfer('running'),
        totalBytes,
        completedBytes: 5,
      }),
      null
    )
  }
  assert.deepEqual(
    getDownloadByteProgress({
      ...transfer('running'),
      totalBytes: 1048576,
      completedBytes: 2097152,
    }),
    { completed: '1.0 MiB', total: '1.0 MiB' }
  )
  assert.deepEqual(
    getDownloadByteProgress({
      ...transfer('completed'),
      totalBytes: 144,
      completedBytes: 144,
    }),
    { completed: '144 B', total: '144 B' }
  )
  assert.deepEqual(
    getDownloadByteProgress({
      ...transfer('running'),
      totalBytes: 131072,
      completedBytes: 65536,
    }),
    { completed: '64.0 KiB', total: '128.0 KiB' }
  )
})

test('remote daemon transfers can continue while the app is backgrounded', () => {
  const policy = getTransferRuntimePolicy({
    platform: 'ios',
    backgroundSeedingEnabled: false,
    hasNativeForegroundService: false,
    nodeMode: 'remote',
  })

  assert.deepEqual(policy, {
    canContinueInBackground: true,
    requiresForegroundService: false,
    transport: 'remote-daemon',
  })
  assert.equal(
    getTransferRuntimeStatus([transfer('running')], 'background', policy),
    'background-running'
  )
})

test('a disconnected remote node cannot be advertised as background-running', () => {
  const policy = getTransferRuntimePolicy({
    platform: 'android',
    backgroundSeedingEnabled: true,
    hasNativeForegroundService: false,
    nodeMode: 'remote',
    nodeReady: false,
  })

  assert.equal(policy.canContinueInBackground, false)
  assert.equal(
    getTransferRuntimeStatus([transfer('running')], 'background', policy),
    'background-waiting'
  )
})

test('local mobile transfers wait for resume until a native background service exists', () => {
  const policy = getTransferRuntimePolicy({
    platform: 'android',
    backgroundSeedingEnabled: true,
    hasNativeForegroundService: false,
    nodeMode: 'local',
  })

  assert.equal(policy.canContinueInBackground, false)
  assert.equal(policy.transport, 'foreground-only')
  assert.equal(
    getTransferRuntimeStatus([transfer('queued')], 'background', policy),
    'background-waiting'
  )
  assert.equal(getTransferRuntimeStatus([], 'background', policy), 'idle')
})

test('android foreground service is opt-in and explicit', () => {
  const policy = getTransferRuntimePolicy({
    platform: 'android',
    backgroundSeedingEnabled: true,
    hasNativeForegroundService: true,
    nodeMode: 'local',
  })

  assert.deepEqual(policy, {
    canContinueInBackground: true,
    requiresForegroundService: true,
    transport: 'android-foreground-service',
  })
})

test('the transfer view follows the download that just ended', () => {
  const at = (id: string, status: MobileTransfer['status']) => ({
    ...transfer(status),
    id,
  })
  const history = Array.from({ length: 20 }, (_, i) => at(`h${i}`, 'completed'))

  // A new download starts, runs, then ends; the history stays at 20 records.
  assert.equal(
    getNextTransferView(history, [at('a', 'running'), ...history]),
    'active'
  )
  assert.equal(
    getNextTransferView([at('a', 'queued')], [at('a', 'running')]),
    null
  )
  assert.equal(
    getNextTransferView(
      [at('a', 'running'), ...history],
      [at('a', 'completed'), ...history.slice(0, 19)]
    ),
    'completed'
  )
  assert.equal(
    getNextTransferView([at('a', 'running')], [at('a', 'failed')]),
    'failed'
  )
  // Ended before the page saw it running.
  assert.equal(
    getNextTransferView(history, [at('b', 'completed'), ...history]),
    'completed'
  )
  // Another one is still running; a cancelled record is gone; nothing changed.
  assert.equal(
    getNextTransferView(
      [at('a', 'running'), at('b', 'running')],
      [at('b', 'running'), at('a', 'completed')]
    ),
    'active'
  )
  assert.equal(getNextTransferView([at('a', 'running')], []), null)
  assert.equal(getNextTransferView(history, history), null)
})
