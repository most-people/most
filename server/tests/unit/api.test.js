import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert'
import {
  api,
  checkBackendConnectionTarget,
  clearBackendConnection,
  configureBackend,
  fetchNodeVersion,
  getAuthenticatedWebSocketUrl,
  getApiErrorMessage,
  getApiErrorPayload,
  getBackendConnectionCandidates,
  getBackendUrlExport,
  getLocalInviteConnection,
  getNodeHistoryExport,
  getRemoteInviteExport,
  getRemoteNodesExport,
  getRemoteUrlExport,
  setBackendInvite,
  setBackendUrl,
} from '../../src/utils/api.js'
import { verifyAuthHeader } from '../../src/utils/auth.js'
import { createLoginSession } from '../../src/utils/userIdentity.js'

class MemoryStorage {
  #items = new Map()

  getItem(key) {
    return this.#items.has(key) ? this.#items.get(key) : null
  }

  setItem(key, value) {
    this.#items.set(key, String(value))
  }

  removeItem(key) {
    this.#items.delete(key)
  }

  clear() {
    this.#items.clear()
  }
}

function installBrowserEnv({
  hostname = 'app.example.com',
  origin = 'https://app.example.com',
} = {}) {
  globalThis.window = {
    location: {
      hostname,
      origin,
    },
  }
  globalThis.localStorage = new MemoryStorage()
}

function installWebSocketProbe({
  opens = true,
  urls = [],
  instances = [],
} = {}) {
  globalThis.WebSocket = class FakeWebSocket {
    constructor(url) {
      this.url = url
      this.closeCount = 0
      urls.push(url)
      instances.push(this)
      queueMicrotask(() => {
        if (opens) {
          this.onopen?.()
        } else if (opens === false) {
          this.onerror?.(new Error('failed'))
        }
      })
    }

    close() {
      this.closeCount += 1
    }
  }
}

const STORED_IDENTITY = (
  await createLoginSession('api-unit-user', 'api-unit-password')
).identity

function installStoredIdentity() {
  localStorage.setItem('mostbox_identity', JSON.stringify(STORED_IDENTITY))
}

function capabilitiesResponse(extra = {}) {
  return new Response(
    JSON.stringify({
      ...extra,
      remoteAccess: false,
      inviteRequired: true,
      inviteConfigured: false,
      authenticated: false,
      userAddress: null,
      adminAvailable: true,
      listenHost: '127.0.0.1',
    }),
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }
  )
}

describe('api browser helpers', () => {
  const originalWindow = globalThis.window
  const originalLocalStorage = globalThis.localStorage
  const originalFetch = globalThis.fetch
  const originalWebSocket = globalThis.WebSocket

  beforeEach(() => {
    installBrowserEnv()
  })

  afterEach(() => {
    clearBackendConnection()

    if (originalWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = originalWindow
    }

    if (originalLocalStorage === undefined) {
      delete globalThis.localStorage
    } else {
      globalThis.localStorage = originalLocalStorage
    }

    if (originalFetch === undefined) {
      delete globalThis.fetch
    } else {
      globalThis.fetch = originalFetch
    }

    if (originalWebSocket === undefined) {
      delete globalThis.WebSocket
    } else {
      globalThis.WebSocket = originalWebSocket
    }
  })

  describe('getBackendConnectionCandidates()', () => {
    it('builds secure-first candidates for an address without a protocol', () => {
      assert.deepStrictEqual(
        getBackendConnectionCandidates(' node.example.com:1976/base/ '),
        [
          'https://node.example.com:1976/base',
          'http://node.example.com:1976/base',
        ]
      )
    })

    it('keeps an explicit HTTP or HTTPS protocol', () => {
      assert.deepStrictEqual(
        getBackendConnectionCandidates('http://node.example.com/base/'),
        ['http://node.example.com/base']
      )
      assert.deepStrictEqual(
        getBackendConnectionCandidates('https://node.example.com'),
        ['https://node.example.com']
      )
    })

    it('rejects invalid addresses and unsupported protocols', () => {
      assert.deepStrictEqual(getBackendConnectionCandidates('not a host'), [])
      assert.deepStrictEqual(
        getBackendConnectionCandidates('ftp://node.example.com'),
        []
      )
    })
  })

  describe('getAuthenticatedWebSocketUrl() URL', () => {
    it('uses the localhost daemon by default on a local frontend', async () => {
      installBrowserEnv({
        hostname: 'localhost',
        origin: 'http://localhost:3000',
      })

      assert.strictEqual(
        await getAuthenticatedWebSocketUrl(),
        'ws://localhost:1976/ws'
      )
    })

    it('uses the current origin when no backend is configured remotely', async () => {
      assert.strictEqual(
        await getAuthenticatedWebSocketUrl(),
        'wss://app.example.com/ws'
      )
    })

    it('preserves a configured backend base path', async () => {
      configureBackend({
        url: 'http://node.example.com:1976/mostbox/',
        invite: '',
      })

      assert.strictEqual(
        await getAuthenticatedWebSocketUrl('/ws'),
        'ws://node.example.com:1976/mostbox/ws'
      )
      assert.strictEqual(
        await getAuthenticatedWebSocketUrl('events'),
        'ws://node.example.com:1976/mostbox/events'
      )
    })

    it('uses wss for https backends', async () => {
      configureBackend({
        url: 'https://node.example.com/base',
        invite: '',
      })

      assert.strictEqual(
        await getAuthenticatedWebSocketUrl('/ws'),
        'wss://node.example.com/base/ws'
      )
    })
  })

  describe('getAuthenticatedWebSocketUrl()', () => {
    it('attaches the remote invite to non-local WebSocket URLs', async () => {
      configureBackend({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })

      const url = new URL(await getAuthenticatedWebSocketUrl('/ws'))

      assert.strictEqual(
        url.toString(),
        'wss://node.example.com/base/ws?invite=invite-code'
      )
    })

    // A node with an administration password asks its own computer too.
    it('keeps and sends the invite of a node on this computer', async () => {
      configureBackend({
        url: 'http://localhost:1976',
        invite: 'invite-code',
      })

      assert.deepStrictEqual(getLocalInviteConnection(), {
        url: 'http://localhost:1976',
        invite: 'invite-code',
      })
      assert.strictEqual(
        await getAuthenticatedWebSocketUrl('/ws'),
        'ws://localhost:1976/ws?invite=invite-code'
      )

      configureBackend({ url: 'http://localhost:1976', invite: '' })
      assert.strictEqual(getLocalInviteConnection(), null)
      assert.strictEqual(
        await getAuthenticatedWebSocketUrl('/ws'),
        'ws://localhost:1976/ws'
      )

      configureBackend({ url: 'https://node.example.com', invite: 'other' })
      assert.strictEqual(getLocalInviteConnection(), null)
    })
  })

  describe('remote node history', () => {
    it('includes the localhost node on a local frontend', () => {
      installBrowserEnv({
        hostname: 'localhost',
        origin: 'http://localhost:3000',
      })

      assert.deepStrictEqual(
        getNodeHistoryExport().map(node => ({
          url: node.url,
          active: node.active,
          local: node.local,
        })),
        [
          {
            url: 'http://localhost:1976',
            active: true,
            local: true,
          },
        ]
      )
    })

    it('keeps an active remote node list when the backend falls back to localhost', () => {
      configureBackend({
        url: 'https://first.example.com/base',
        invite: 'first-code',
      })
      configureBackend({
        url: 'https://second.example.com/base',
        invite: 'second-code',
      })

      setBackendUrl('http://localhost:1976')
      setBackendInvite('')

      assert.strictEqual(getBackendUrlExport(), 'http://localhost:1976')
      assert.strictEqual(
        getRemoteUrlExport(),
        'https://second.example.com/base'
      )
      assert.strictEqual(getRemoteInviteExport(), 'second-code')
      assert.deepStrictEqual(
        getRemoteNodesExport().map(node => ({
          url: node.url,
          invite: node.invite,
          active: node.active,
        })),
        [
          {
            url: 'https://second.example.com/base',
            invite: 'second-code',
            active: true,
          },
          {
            url: 'https://first.example.com/base',
            invite: 'first-code',
            active: false,
          },
        ]
      )
      assert.deepStrictEqual(
        getNodeHistoryExport().map(node => ({
          url: node.url,
          active: node.active,
          local: node.local,
        })),
        [
          {
            url: 'http://localhost:1976',
            active: true,
            local: true,
          },
          {
            url: 'https://second.example.com/base',
            active: false,
            local: false,
          },
          {
            url: 'https://first.example.com/base',
            active: false,
            local: false,
          },
        ]
      )
    })

    it('clears active remote when explicitly switching to the localhost node', () => {
      configureBackend({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })

      configureBackend({
        url: 'http://localhost:1976',
        invite: '',
      })

      assert.strictEqual(getBackendUrlExport(), 'http://localhost:1976')
      assert.strictEqual(getRemoteUrlExport(), '')
      assert.strictEqual(getRemoteInviteExport(), '')
      assert.deepStrictEqual(
        getRemoteNodesExport().map(node => ({
          url: node.url,
          active: node.active,
        })),
        [{ url: 'https://node.example.com/base', active: false }]
      )
      assert.deepStrictEqual(
        getNodeHistoryExport().map(node => ({
          url: node.url,
          active: node.active,
          local: node.local,
        })),
        [
          {
            url: 'http://localhost:1976',
            active: true,
            local: true,
          },
          {
            url: 'https://node.example.com/base',
            active: false,
            local: false,
          },
        ]
      )
    })

    it('keeps the node list but clears active remote on explicit disconnect', () => {
      configureBackend({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })

      clearBackendConnection()

      assert.strictEqual(getRemoteUrlExport(), '')
      assert.strictEqual(getRemoteInviteExport(), '')
      assert.deepStrictEqual(
        getRemoteNodesExport().map(node => ({
          url: node.url,
          active: node.active,
        })),
        [{ url: 'https://node.example.com/base', active: false }]
      )
    })
  })

  describe('api request auth', () => {
    it('reads ky HTTPError data after the response body is consumed', async () => {
      installBrowserEnv({
        hostname: 'localhost',
        origin: 'http://localhost:3000',
      })
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({
            error: 'Folder file is not locally available',
            code: 'VALIDATION_ERROR',
          }),
          {
            status: 400,
            headers: { 'content-type': 'application/json' },
          }
        )

      try {
        await api.post('/api/folder/share', { json: { path: 'Show' } }).json()
        assert.fail('expected request to fail')
      } catch (err) {
        assert.strictEqual(err.response.bodyUsed, true)
        assert.strictEqual(
          await getApiErrorMessage(err, 'fallback'),
          'Folder file is not locally available'
        )
        assert.deepStrictEqual(await getApiErrorPayload(err), {
          status: 400,
          code: 'VALIDATION_ERROR',
          errorCode: undefined,
          details: undefined,
          error: 'Folder file is not locally available',
        })
      }
    })

    it('signs the rewritten backend path behind a reverse proxy prefix', async () => {
      configureBackend({
        url: 'https://node.example.com/fe-customer-api',
        invite: 'invite-code',
      })
      installStoredIdentity()
      globalThis.fetch = async request => {
        assert.strictEqual(
          request.url,
          'https://node.example.com/fe-customer-api/api/channels'
        )
        assert.strictEqual(
          request.headers.get('x-mostbox-invite'),
          'invite-code'
        )
        assert.strictEqual(
          verifyAuthHeader(
            request.headers.get('authorization'),
            'POST',
            '/api/channels'
          ).ok,
          true
        )
        return new Response('{}', { status: 200 })
      }

      await api.post('/api/channels', { json: { name: 'test' } }).json()
    })
  })

  describe('fetchNodeVersion()', () => {
    it('reads the version with the invite header', async () => {
      let request
      globalThis.fetch = async (input, init) => {
        request = { url: String(input), headers: init.headers }
        return capabilitiesResponse({ version: '0.9.1' })
      }
      const result = await fetchNodeVersion({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })
      assert.deepStrictEqual(result, { reachable: true, version: '0.9.1' })
      assert.strictEqual(
        request.url,
        'https://node.example.com/base/api/remote/capabilities'
      )
      assert.strictEqual(request.headers['x-mostbox-invite'], 'invite-code')
    })

    it('reports a reachable node without a version as null', async () => {
      globalThis.fetch = async () => capabilitiesResponse()
      assert.deepStrictEqual(
        await fetchNodeVersion({ url: 'https://node.example.com' }),
        { reachable: true, version: null }
      )
    })

    it('reports unreachable for refusals, other servers and errors', async () => {
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ code: 'INVALID_INVITE' }), {
          status: 403,
        })
      assert.deepStrictEqual(
        await fetchNodeVersion({ url: 'https://node.example.com' }),
        { reachable: false, version: null }
      )
      globalThis.fetch = async () => new Response('{"version":"1.0.0"}')
      assert.deepStrictEqual(
        await fetchNodeVersion({ url: 'https://node.example.com' }),
        { reachable: false, version: null }
      )
      globalThis.fetch = async () => {
        throw new TypeError('network down')
      }
      assert.deepStrictEqual(
        await fetchNodeVersion({ url: 'https://node.example.com' }),
        { reachable: false, version: null }
      )
      assert.deepStrictEqual(await fetchNodeVersion({ url: '' }), {
        reachable: false,
        version: null,
      })
    })
  })

  describe('checkBackendConnectionTarget()', () => {
    it('reports http when the capability probe fails', async () => {
      const wsUrls = []
      globalThis.fetch = async () => new Response('{}', { status: 503 })
      installWebSocketProbe({ urls: wsUrls })
      installStoredIdentity()

      const result = await checkBackendConnectionTarget({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })

      assert.deepStrictEqual(result, {
        ok: false,
        reason: 'http',
        retryable: true,
        status: 503,
      })
      assert.strictEqual(wsUrls.length, 1)
      assert.strictEqual(new URL(wsUrls[0]).pathname, '/base/ws')
      assert.strictEqual(
        new URL(wsUrls[0]).searchParams.get('invite'),
        'invite-code'
      )
    })

    it('reports ws when HTTP works but the WebSocket probe fails', async () => {
      const wsUrls = []
      globalThis.fetch = async input => {
        assert.strictEqual(
          String(input),
          'https://node.example.com/base/api/remote/capabilities'
        )
        return capabilitiesResponse()
      }
      installWebSocketProbe({ opens: false, urls: wsUrls })
      installStoredIdentity()

      const result = await checkBackendConnectionTarget({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })

      assert.deepStrictEqual(result, {
        ok: false,
        reason: 'ws',
        retryable: true,
      })
      assert.strictEqual(wsUrls.length, 1)
      assert.strictEqual(new URL(wsUrls[0]).pathname, '/base/ws')
      assert.strictEqual(
        new URL(wsUrls[0]).searchParams.get('invite'),
        'invite-code'
      )
    })

    it('returns ok only when HTTP and WebSocket both work', async () => {
      globalThis.fetch = async () => capabilitiesResponse()
      installWebSocketProbe()
      installStoredIdentity()

      const result = await checkBackendConnectionTarget({
        url: 'https://node.example.com/base',
      })

      assert.deepStrictEqual(result, {
        ok: true,
        url: 'https://node.example.com/base',
      })
    })

    it('skips the signed WebSocket probe before login', async () => {
      const wsUrls = []
      globalThis.fetch = async () => capabilitiesResponse()
      installWebSocketProbe({ urls: wsUrls })

      const result = await checkBackendConnectionTarget({
        url: 'https://node.example.com/base',
        invite: 'invite-code',
      })

      assert.deepStrictEqual(result, {
        ok: true,
        url: 'https://node.example.com/base',
      })
      assert.deepStrictEqual(wsUrls, [])
    })

    it('does not require WebSocket in a non-browser runtime', async () => {
      delete globalThis.WebSocket
      globalThis.fetch = async () => capabilitiesResponse()

      const result = await checkBackendConnectionTarget({
        url: 'https://node.example.com/base',
      })

      assert.deepStrictEqual(result, {
        ok: true,
        url: 'https://node.example.com/base',
      })
    })

    it('rejects non-MostBox HTTP responses', async () => {
      globalThis.fetch = async () =>
        new Response('<html>not the daemon</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })

      const result = await checkBackendConnectionTarget({
        url: 'https://node.example.com/base',
      })

      assert.deepStrictEqual(result, {
        ok: false,
        reason: 'http',
        retryable: false,
        status: 200,
      })
    })

    it('detects HTTPS without sending credentials during protocol selection', async () => {
      const requests = []
      globalThis.fetch = async (input, init) => {
        requests.push({
          url: String(input),
          invite: new Headers(init?.headers).get('x-mostbox-invite'),
          authorization: new Headers(init?.headers).get('authorization'),
        })
        return capabilitiesResponse()
      }

      const result = await checkBackendConnectionTarget({
        url: 'node.example.com/base/',
        invite: 'invite-code',
      })

      assert.deepStrictEqual(result, {
        ok: true,
        url: 'https://node.example.com/base',
      })
      assert.deepStrictEqual(requests, [
        {
          url: 'https://node.example.com/base/api/remote/capabilities',
          invite: null,
          authorization: null,
        },
        {
          url: 'https://node.example.com/base/api/remote/capabilities',
          invite: 'invite-code',
          authorization: null,
        },
      ])
    })

    it('falls back to HTTP only when HTTPS is not a MostBox endpoint', async () => {
      const urls = []
      globalThis.fetch = async input => {
        const url = String(input)
        urls.push(url)
        if (url.startsWith('https://')) {
          throw new TypeError('TLS unavailable')
        }
        return capabilitiesResponse()
      }

      const result = await checkBackendConnectionTarget({
        url: 'node.example.com:1976/base',
      })

      assert.deepStrictEqual(result, {
        ok: true,
        url: 'http://node.example.com:1976/base',
      })
      assert.deepStrictEqual(urls, [
        'https://node.example.com:1976/base/api/remote/capabilities',
        'http://node.example.com:1976/base/api/remote/capabilities',
        'http://node.example.com:1976/base/api/remote/capabilities',
      ])
    })

    it('does not downgrade after HTTPS identifies a protected MostBox node', async () => {
      const urls = []
      globalThis.fetch = async input => {
        urls.push(String(input))
        return new Response(
          JSON.stringify({
            error: 'Remote node invite required',
            code: 'INVALID_INVITE',
          }),
          {
            status: 403,
            headers: { 'content-type': 'application/json' },
          }
        )
      }

      const result = await checkBackendConnectionTarget({
        url: 'node.example.com',
        invite: 'wrong-invite',
      })

      assert.deepStrictEqual(result, {
        ok: false,
        reason: 'http',
        retryable: false,
        status: 403,
        code: 'INVALID_INVITE',
      })
      assert.strictEqual(urls.length, 2)
      assert.ok(urls.every(url => url.startsWith('https://')))
    })

    it('does not downgrade after the HTTPS WebSocket probe fails', async () => {
      const fetchUrls = []
      const wsUrls = []
      globalThis.fetch = async input => {
        fetchUrls.push(String(input))
        return capabilitiesResponse()
      }
      installStoredIdentity()
      installWebSocketProbe({ opens: false, urls: wsUrls })

      const result = await checkBackendConnectionTarget({
        url: 'node.example.com/base',
        invite: 'invite-code',
      })

      assert.deepStrictEqual(result, {
        ok: false,
        reason: 'ws',
        retryable: true,
      })
      assert.ok(fetchUrls.every(url => url.startsWith('https://')))
      assert.ok(wsUrls.every(url => url.startsWith('wss://')))
    })

    for (const status of [408, 429, 500, 502, 503, 504]) {
      it(`allows retrying HTTP ${status} without retrying inside the probe`, async () => {
        let requests = 0
        globalThis.fetch = async () => {
          requests += 1
          return new Response('{}', { status })
        }

        const result = await checkBackendConnectionTarget({
          url: 'https://node.example.com',
        })

        assert.deepStrictEqual(result, {
          ok: false,
          reason: 'http',
          retryable: true,
          status,
        })
        assert.strictEqual(requests, 1)
      })
    }

    for (const status of [400, 401, 403, 404, 413, 501]) {
      it(`does not retry HTTP ${status}`, async () => {
        globalThis.fetch = async () => new Response('{}', { status })

        assert.deepStrictEqual(
          await checkBackendConnectionTarget({
            url: 'https://node.example.com',
          }),
          { ok: false, reason: 'http', retryable: false, status }
        )
      })
    }

    it('rejects invalid addresses without a network request', async () => {
      globalThis.fetch = async () => assert.fail('Unexpected request')

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({ url: 'not a host' }),
        { ok: false, reason: 'http', retryable: false }
      )
    })

    it('allows retrying network errors', async () => {
      globalThis.fetch = async () => {
        throw new TypeError('Failed to fetch')
      }

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({ url: 'https://node.example.com' }),
        { ok: false, reason: 'http', retryable: true }
      )
    })

    it('allows retrying the existing HTTP timeout', async context => {
      const timeoutController = new AbortController()
      context.mock.method(AbortSignal, 'timeout', milliseconds => {
        assert.strictEqual(milliseconds, 3000)
        return timeoutController.signal
      })
      globalThis.fetch = async (_, { signal }) => {
        timeoutController.abort(new DOMException('Timed out', 'TimeoutError'))
        signal.throwIfAborted()
      }

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({ url: 'https://node.example.com' }),
        { ok: false, reason: 'http', retryable: true, code: 'TIMEOUT' }
      )
    })

    for (const error of [
      new TypeError('Response body interrupted'),
      new DOMException('Timed out', 'TimeoutError'),
    ]) {
      it(`allows retrying a response body ${error.name}`, async () => {
        globalThis.fetch = async () => ({
          ok: true,
          status: 200,
          json: async () => {
            throw error
          },
        })

        assert.deepStrictEqual(
          await checkBackendConnectionTarget({
            url: 'https://node.example.com',
          }),
          {
            ok: false,
            reason: 'http',
            retryable: true,
            status: 200,
            ...(error.name === 'TimeoutError' ? { code: 'TIMEOUT' } : {}),
          }
        )
      })
    }

    it('rejects valid JSON that is not a MostBox capabilities response', async () => {
      globalThis.fetch = async () => new Response('{}')

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({ url: 'https://node.example.com' }),
        { ok: false, reason: 'http', retryable: false, status: 200 }
      )
    })

    it('keeps a transient candidate failure when neither protocol identifies a node', async () => {
      globalThis.fetch = async input => {
        if (String(input).startsWith('https:')) {
          throw new TypeError('Temporarily unreachable')
        }
        return new Response('<html>Not MostBox</html>')
      }

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({ url: 'node.example.com' }),
        { ok: false, reason: 'http', retryable: true }
      )
    })

    it('classifies permanent protocol-selection failures without sending credentials', async () => {
      globalThis.fetch = async (_, init) => {
        assert.strictEqual(init.headers, undefined)
        return new Response('<html>Not MostBox</html>')
      }

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({
          url: 'node.example.com',
          invite: 'must-not-be-sent',
        }),
        { ok: false, reason: 'http', retryable: false, status: 200 }
      )
    })

    it('allows retrying protocol-selection response body interruptions', async () => {
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new TypeError('Response interrupted')
        },
      })

      assert.deepStrictEqual(
        await checkBackendConnectionTarget({ url: 'node.example.com' }),
        { ok: false, reason: 'http', retryable: true, status: 200 }
      )
    })

    it('propagates cancellation before starting a probe', async () => {
      const controller = new AbortController()
      const reason = new Error('Cancelled join')
      controller.abort(reason)
      globalThis.fetch = async () => assert.fail('Unexpected request')

      await assert.rejects(
        checkBackendConnectionTarget({
          url: 'https://node.example.com',
          signal: controller.signal,
        }),
        error => error === reason
      )
    })

    it('propagates cancellation during protocol selection without trying HTTP', async () => {
      const controller = new AbortController()
      const requests = []
      globalThis.fetch = async (input, { signal }) => {
        requests.push(String(input))
        controller.abort()
        signal.throwIfAborted()
      }

      await assert.rejects(
        checkBackendConnectionTarget({
          url: 'node.example.com',
          signal: controller.signal,
        }),
        { name: 'AbortError' }
      )
      assert.deepStrictEqual(requests, [
        'https://node.example.com/api/remote/capabilities',
      ])
    })

    it('propagates cancellation while reading a successful response body', async () => {
      const controller = new AbortController()
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => {
          controller.abort()
          return capabilitiesResponse().json()
        },
      })

      await assert.rejects(
        checkBackendConnectionTarget({
          url: 'https://node.example.com',
          signal: controller.signal,
        }),
        { name: 'AbortError' }
      )
    })

    for (const opens of [true, false]) {
      it(`closes and detaches the WebSocket after ${opens ? 'success' : 'failure'}`, async context => {
        context.mock.timers.enable({ apis: ['setTimeout'] })
        const instances = []
        globalThis.fetch = async () => capabilitiesResponse()
        installWebSocketProbe({ opens, instances })
        installStoredIdentity()

        await checkBackendConnectionTarget({ url: 'https://node.example.com' })
        const [ws] = instances
        assert.strictEqual(ws.closeCount, 1)
        assert.strictEqual(ws.onopen, null)
        assert.strictEqual(ws.onerror, null)
        assert.strictEqual(ws.onclose, null)
        context.mock.timers.tick(4000)
        assert.strictEqual(ws.closeCount, 1)
      })
    }

    it('cleans up HTTP and WebSocket probes when cancelled during connection', async context => {
      context.mock.timers.enable({ apis: ['setTimeout'] })
      const controller = new AbortController()
      const wsCreated = Promise.withResolvers()
      const reason = new Error('Join no longer active')
      let httpSignal
      let closeCount = 0
      globalThis.fetch = async (_, { signal }) => {
        httpSignal = signal
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
        })
      }
      globalThis.WebSocket = class {
        constructor() {
          wsCreated.resolve(this)
        }

        close() {
          closeCount += 1
        }
      }
      installStoredIdentity()
      const probe = checkBackendConnectionTarget({
        url: 'https://node.example.com',
        signal: controller.signal,
      })
      const ws = await wsCreated.promise
      controller.abort(reason)

      await assert.rejects(probe, error => error === reason)
      assert.strictEqual(httpSignal.aborted, true)
      assert.strictEqual(closeCount, 1)
      assert.strictEqual(ws.onopen, null)
      assert.strictEqual(ws.onerror, null)
      assert.strictEqual(ws.onclose, null)
      context.mock.timers.tick(4000)
      assert.strictEqual(closeCount, 1)
    })

    it('closes a timed-out WebSocket after the existing four-second limit', async context => {
      context.mock.timers.enable({ apis: ['setTimeout'] })
      const wsCreated = Promise.withResolvers()
      let closeCount = 0
      globalThis.fetch = async () => capabilitiesResponse()
      globalThis.WebSocket = class {
        constructor() {
          wsCreated.resolve(this)
        }

        close() {
          closeCount += 1
        }
      }
      installStoredIdentity()
      const probe = checkBackendConnectionTarget({
        url: 'https://node.example.com',
      })
      const ws = await wsCreated.promise
      context.mock.timers.tick(3999)
      assert.strictEqual(closeCount, 0)
      context.mock.timers.tick(1)

      assert.deepStrictEqual(await probe, {
        ok: false,
        reason: 'ws',
        retryable: true,
      })
      assert.strictEqual(closeCount, 1)
      assert.strictEqual(ws.onclose, null)
    })
  })
})
