// System notifications for new chat messages, off until the user turns them
// on for this device. They never contain the message itself.
const STORAGE_KEY = 'mostbox.chat.notifications'

/** Browsers offer notifications only to secure pages (https or localhost). */
export function areChatNotificationsSupported() {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'Notification' in window
  )
}

function isEnabled() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** @returns {'unsupported' | 'blocked' | 'on' | 'off'} */
export function getChatNotificationState() {
  if (!areChatNotificationsSupported()) return 'unsupported'
  if (window.Notification.permission === 'denied') return 'blocked'
  return isEnabled() && window.Notification.permission === 'granted'
    ? 'on'
    : 'off'
}

/**
 * Turns notifications on, asking for permission if needed, and shows `sample`
 * so the user sees that they arrive. Throws when they cannot be shown.
 */
export async function enableChatNotifications(sample) {
  if (!areChatNotificationsSupported()) return 'unsupported'
  if ((await window.Notification.requestPermission()) === 'granted') {
    show({ ...sample, tag: STORAGE_KEY })
    window.localStorage.setItem(STORAGE_KEY, '1')
  }
  return getChatNotificationState()
}

export function disableChatNotifications() {
  window.localStorage.removeItem(STORAGE_KEY)
  return getChatNotificationState()
}

/**
 * Whether a message is worth a notification: someone else's, sent since the
 * page opened (a node catching up replays older ones), while the user is not
 * looking at the page.
 */
export function shouldNotifyChatMessage({
  message,
  userAddress,
  since,
  focused,
}) {
  if (focused || !message || message.type === 'system') return false
  if (!(Number(message.timestamp) >= since)) return false
  return (
    String(message.author || '').toLowerCase() !==
    String(userAddress || '').toLowerCase()
  )
}

/** One notification per chat: a newer one replaces it. */
export function showChatNotification(input) {
  if (getChatNotificationState() !== 'on') return
  try {
    show(input)
  } catch {
    // Mobile browsers have the API but refuse to construct one.
  }
}

function show({ title, body, tag, onOpen }) {
  // The page plays its own sound.
  const notification = new window.Notification(title, {
    body,
    tag,
    silent: true,
    icon: '/logo-512.png',
  })
  notification.onclick = () => {
    notification.close()
    // The desktop window may be hidden in the tray, which focus() cannot undo.
    if (window.electronAPI?.showWindow) window.electronAPI.showWindow()
    else window.focus()
    onOpen?.()
  }
}
