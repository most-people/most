// ADB UI automation for the installed MostBox Android app, shared by
// scripts/android-device-chat.js and the `android` seed of
// scripts/real-network-relay.js. Screens are read with `uiautomator dump`
// (3.3-3.7 s each on a Redmi K30S Ultra), so times measured through it
// include up to one dump.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
export const PACKAGE = 'most.box'

export const adb = (...argv) =>
  run('adb', argv, { maxBuffer: 16 << 20, windowsHide: true }).then(
    r => r.stdout
  )

/** Visible nodes with text or a content description, and their centres. */
export async function screen() {
  await adb('shell', 'uiautomator', 'dump', '/sdcard/most-ui.xml').catch(
    () => {}
  )
  const xml = await adb('exec-out', 'cat', '/sdcard/most-ui.xml')
  const nodes = []
  for (const [node] of xml.matchAll(/<node [^>]*>/g)) {
    const text = node.match(/ text="([^"]*)"/)?.[1] || ''
    const desc = node.match(/content-desc="([^"]*)"/)?.[1] || ''
    const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
    if (!b || (!text && !desc)) continue
    const [x1, y1, x2, y2] = b.slice(1).map(Number)
    if (x2 === 0 && y2 === 0) continue
    nodes.push({ text, desc, x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 })
  }
  return nodes
}

export const has = (nodes, value) =>
  nodes.some(n => n.text.includes(value) || n.desc.includes(value))

export const exact = value => n => n.text === value || n.desc === value

/** Taps the last node matching `match`; false when there is none. */
export async function tap(match, nodes) {
  nodes ??= await screen()
  const node = nodes.findLast(n => match(n))
  if (!node) return false
  await adb('shell', 'input', 'tap', String(node.x), String(node.y))
  return true
}

/** Dumps until `check(nodes)` holds; the nodes, or null after `timeout`. */
export async function waitFor(check, timeout = 30000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const nodes = await screen()
    if (check(nodes)) return nodes
  }
  return null
}

export const launch = () =>
  adb(
    'shell',
    'monkey',
    '-p',
    PACKAGE,
    '-c',
    'android.intent.category.LAUNCHER',
    '1'
  )
export const forceStop = () => adb('shell', 'am', 'force-stop', PACKAGE)

/** 'wifi', 'cellular' or 'unknown', from the connected networks. */
export async function networkType() {
  const network = await adb('shell', 'dumpsys', 'connectivity')
  if (/ni\{WIFI[^}]*CONNECTED/.test(network)) return 'wifi'
  if (/ni\{MOBILE[^}]*CONNECTED/.test(network)) return 'cellular'
  return 'unknown'
}

export async function deviceName() {
  const [model, android] = await Promise.all([
    adb('shell', 'getprop', 'ro.product.model'),
    adb('shell', 'getprop', 'ro.build.version.release'),
  ])
  return `${model.trim()} Android ${android.trim()}`
}
