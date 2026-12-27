import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  disableChatNotifications,
  enableChatNotifications,
  getChatNotificationState,
  shouldNotifyChatMessage,
  showChatNotification,
} from '../lib/chatNotifications.js'

function setUpWindow({ answer = 'granted', secure = true, refuse = false }) {
  const shown = []
  const values = new Map()
  class Notification {
    static permission = 'default'
    static async requestPermission() {
      Notification.permission = answer
      return answer
    }
    constructor(title, options) {
      if (refuse) throw new TypeError('Illegal constructor')
      Object.assign(this, { title, options, close() {} })
      shown.push(this)
    }
  }
  globalThis.window = {
    isSecureContext: secure,
    Notification,
    focus() {},
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  }
  return shown
}

describe('chat notifications', () => {
  afterEach(() => {
    delete globalThis.window
  })

  it('shows nothing until turned on, and nothing after turning off', async () => {
    const shown = setUpWindow({})
    showChatNotification({ title: 'a' })
    assert.equal(getChatNotificationState(), 'off')
    assert.equal(await enableChatNotifications({ title: 'sample' }), 'on')
    let opened = 0
    showChatNotification({ title: 'b', tag: 'room', onOpen: () => opened++ })
    assert.deepEqual(
      shown.map(item => item.title),
      ['sample', 'b']
    )
    shown[1].onclick()
    assert.equal(opened, 1)
    assert.equal(disableChatNotifications(), 'off')
    showChatNotification({ title: 'c' })
    assert.equal(shown.length, 2)
  })

  it('opens the hidden desktop window on click', async () => {
    const shown = setUpWindow({})
    let raised = 0
    window.electronAPI = { showWindow: () => raised++ }
    await enableChatNotifications({ title: 'sample' })
    shown[0].onclick()
    assert.equal(raised, 1)
  })

  it('stays off when refused, blocked, insecure or not constructible', async () => {
    setUpWindow({ answer: 'denied' })
    assert.equal(await enableChatNotifications({ title: 'x' }), 'blocked')
    setUpWindow({ answer: 'default' })
    assert.equal(await enableChatNotifications({ title: 'x' }), 'off')
    setUpWindow({ secure: false })
    assert.equal(await enableChatNotifications({ title: 'x' }), 'unsupported')
    setUpWindow({ refuse: true })
    await assert.rejects(enableChatNotifications({ title: 'x' }))
    assert.equal(getChatNotificationState(), 'off')
  })

  it('notifies only for new messages from others while not looking', () => {
    const input = {
      message: { author: '0xBB', timestamp: 100 },
      userAddress: '0xaa',
      since: 50,
      focused: false,
    }
    assert.equal(shouldNotifyChatMessage(input), true)
    assert.equal(shouldNotifyChatMessage({ ...input, focused: true }), false)
    assert.equal(shouldNotifyChatMessage({ ...input, since: 101 }), false)
    assert.equal(
      shouldNotifyChatMessage({ ...input, userAddress: '0xbb' }),
      false
    )
    assert.equal(
      shouldNotifyChatMessage({
        ...input,
        message: { ...input.message, type: 'system' },
      }),
      false
    )
  })
})
