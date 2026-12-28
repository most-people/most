export type Rect = { x: number; y: number; width: number; height: number }
export type Size = { width: number; height: number }

const GAP = 10
const EDGE = 8
const ARROW_INSET = 16

/**
 * Where a message's menu goes inside the message list: above the bubble, else
 * below it, else (a message taller than the screen) in the middle, without an
 * arrow. `bubble` is relative to the list.
 */
export function getBubbleMenuPosition(bubble: Rect, list: Size, menu: Size) {
  const center = bubble.x + bubble.width / 2
  const left = Math.max(
    EDGE,
    Math.min(center - menu.width / 2, list.width - menu.width - EDGE)
  )
  const arrowLeft = Math.max(
    ARROW_INSET,
    Math.min(center - left, menu.width - ARROW_INSET)
  )
  const above = bubble.y - GAP - menu.height
  if (above >= EDGE)
    return { left, top: above, arrowLeft, arrow: 'down' as const }
  const below = bubble.y + bubble.height + GAP
  if (below + menu.height <= list.height - EDGE)
    return { left, top: below, arrowLeft, arrow: 'up' as const }
  return {
    left,
    top: Math.max(EDGE, (list.height - menu.height) / 2),
    arrowLeft,
    arrow: null,
  }
}
