import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getBubbleMenuPosition } from './bubbleMenuPosition'

const list = { width: 390, height: 600 }
const menu = { width: 136, height: 64 }

test('the menu sits above the bubble, centred on it', () => {
  assert.deepEqual(
    getBubbleMenuPosition(
      { x: 60, y: 300, width: 200, height: 40 },
      list,
      menu
    ),
    { left: 92, top: 226, arrowLeft: 68, arrow: 'down' }
  )
})

test('a bubble at the top gets the menu below it', () => {
  const position = getBubbleMenuPosition(
    { x: 60, y: 20, width: 200, height: 40 },
    list,
    menu
  )
  assert.equal(position.top, 70)
  assert.equal(position.arrow, 'up')
})

test('a short bubble at either edge keeps the menu on screen', () => {
  const left = getBubbleMenuPosition(
    { x: 12, y: 300, width: 40, height: 40 },
    list,
    menu
  )
  assert.equal(left.left, 8)
  assert.equal(left.arrowLeft, 24)
  const right = getBubbleMenuPosition(
    { x: 345, y: 300, width: 40, height: 40 },
    list,
    menu
  )
  assert.equal(right.left, 246)
  assert.equal(right.arrowLeft, 119)
})

test('a message taller than the screen gets the menu in the middle', () => {
  assert.deepEqual(
    getBubbleMenuPosition(
      { x: 60, y: -100, width: 250, height: 900 },
      list,
      menu
    ),
    { left: 117, top: 268, arrowLeft: 68, arrow: null }
  )
})
