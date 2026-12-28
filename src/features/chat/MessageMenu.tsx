import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { MessageMenuAnchor } from '~/components/ChatUi'

const GAP = 8

interface MessageMenuProps {
  anchor: MessageMenuAnchor
  ariaLabel: string
  className?: string
  items: Array<{
    key: string
    label: string
    icon: ReactNode
    onSelect: () => void
  }>
  onClose: () => void
}

/** The menu of one message, at the pointer or beside its bubble. */
export function MessageMenu({
  anchor,
  ariaLabel,
  className = '',
  items,
  onClose,
}: MessageMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    // The opening transition scales the menu; offset sizes ignore it.
    const { offsetWidth: width, offsetHeight: height } = menu
    let left: number
    let top: number
    if (anchor.point) {
      left = anchor.point.x
      top = anchor.point.y
    } else {
      const bubble = anchor.element.getBoundingClientRect()
      left = bubble.left + (bubble.width - width) / 2
      top = bubble.top - height - GAP
      // The chat header covers what is above the message list.
      const list = anchor.element.closest('.chat-messages')
      if (top < (list?.getBoundingClientRect().top ?? 0))
        top = bubble.bottom + GAP
    }
    const clamp = (value: number, max: number) =>
      Math.max(GAP, Math.min(value, max - GAP))
    menu.style.setProperty(
      '--action-menu-left',
      `${clamp(left, window.innerWidth - width)}px`
    )
    menu.style.setProperty(
      '--action-menu-top',
      `${clamp(top, window.innerHeight - height)}px`
    )
    menu.classList.add('is-positioned')
    menu.querySelector('button')?.focus({ preventScroll: true })
  }, [anchor])

  useEffect(() => {
    const close = () => onCloseRef.current()
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [])

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      onClose()
      anchor.element.focus({ preventScroll: true })
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const buttons = [...(menuRef.current?.querySelectorAll('button') || [])]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    buttons.at((index + step) % buttons.length)?.focus()
  }

  return createPortal(
    <div
      ref={menuRef}
      className={[
        'ui-action-menu',
        'ui-glass-surface',
        'ui-glass-surface-elevated',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      role="menu"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      onContextMenu={event => event.preventDefault()}
    >
      {items.map(item => (
        <button
          key={item.key}
          type="button"
          className="ui-action-menu-item has-icon"
          role="menuitem"
          onClick={() => {
            onClose()
            item.onSelect()
          }}
        >
          <span className="ui-action-menu-item-icon">{item.icon}</span>
          <span className="ui-action-menu-item-label">{item.label}</span>
        </button>
      ))}
    </div>,
    document.body
  )
}
