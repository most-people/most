import { useEffect, useRef } from 'react'
import type {
  ChangeEvent,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
  RefObject,
  TouchEvent,
} from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Edit2,
  FileText,
  Film,
  Image as ImageIcon,
  Loader,
  MessagesSquare,
  Mic,
  MoreHorizontal,
  Phone,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from 'lucide-react'
import { SafeImage } from '~/components/SafeImage'
import { ActionMenu } from '~/components/ui'
import { useI18n, type MessageKey } from '~/lib/i18n'

type ChatMessageVariant = 'self' | 'other'

type ChannelMemberView = {
  id: string
  name: string
  tag?: string
  avatarSrc: string
  online?: boolean
}

/** Where a message's menu opens: at the pointer, or beside its bubble. */
export type MessageMenuAnchor = {
  element: HTMLElement
  point?: { x: number; y: number }
}

const LONG_PRESS_MS = 500
const LONG_PRESS_MOVE_PX = 10

const ATTACHMENT_MENU_OPTIONS = [
  {
    key: 'image',
    labelKey: 'chat.attachment.image',
    accept: 'image/*',
    icon: ImageIcon,
  },
  {
    key: 'video',
    labelKey: 'chat.attachment.video',
    accept: 'video/*',
    icon: Film,
  },
  {
    key: 'file',
    labelKey: 'chat.attachment.file',
    accept: '',
    icon: FileText,
  },
] as const satisfies ReadonlyArray<{
  key: string
  labelKey: MessageKey
  accept: string
  icon: typeof ImageIcon
}>

const VOICE_MENU_OPTION = {
  key: 'voice',
  labelKey: 'chat.voice.menu',
  icon: Mic,
} as const satisfies {
  key: string
  labelKey: MessageKey
  icon: typeof ImageIcon
}

const DEFAULT_ATTACHMENT_ACCEPT = ATTACHMENT_MENU_OPTIONS.map(
  option => option.accept
).join(',')

export function ChatTextBubble({ children }: { children: ReactNode }) {
  return (
    <div className="message-bubble" translate="no">
      {children}
    </div>
  )
}

export function ChatAttachmentBubble({ children }: { children: ReactNode }) {
  return <div className="message-bubble has-attachment">{children}</div>
}

export function ChatSystemMessageItem({ children }: { children: ReactNode }) {
  return <div className="chat-system-message">{children}</div>
}

/** Right-click, long press, Enter or the menu key opens the message's menu. */
function ChatMessageTarget({
  onOpenMenu,
  children,
}: {
  onOpenMenu: (anchor: MessageMenuAnchor) => void
  children: ReactNode
}) {
  // Safari on iPhone sends no contextmenu event, so a long press is timed here.
  const pressRef = useRef({ timer: 0, x: 0, y: 0, opened: false })

  useEffect(() => () => window.clearTimeout(pressRef.current.timer), [])

  function cancelPress() {
    window.clearTimeout(pressRef.current.timer)
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    cancelPress()
    const press = pressRef.current
    press.opened = false
    if (event.touches.length !== 1) return
    const element = event.currentTarget
    press.x = event.touches[0].clientX
    press.y = event.touches[0].clientY
    press.timer = window.setTimeout(() => {
      press.opened = true
      onOpenMenu({ element })
    }, LONG_PRESS_MS)
  }

  function handleTouchMove(event: TouchEvent<HTMLDivElement>) {
    const { x, y } = pressRef.current
    const { clientX, clientY } = event.touches[0]
    if (Math.hypot(clientX - x, clientY - y) > LONG_PRESS_MOVE_PX) cancelPress()
  }

  function handleContextMenu(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault()
    cancelPress()
    if (pressRef.current.opened) return
    const { pointerType } = event.nativeEvent as PointerEvent
    const byMouse = event.button === 2 && pointerType !== 'touch'
    onOpenMenu({
      element: event.currentTarget,
      ...(byMouse ? { point: { x: event.clientX, y: event.clientY } } : {}),
    })
    // The finger is still down: releasing it must not open the attachment.
    pressRef.current.opened = pointerType === 'touch'
  }

  return (
    <div
      className="chat-message-target"
      tabIndex={0}
      role="group"
      aria-haspopup="menu"
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={cancelPress}
      onTouchCancel={cancelPress}
      onClickCapture={event => {
        if (!pressRef.current.opened) return
        pressRef.current.opened = false
        event.preventDefault()
        event.stopPropagation()
      }}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.target !== event.currentTarget)
          return
        event.preventDefault()
        onOpenMenu({ element: event.currentTarget })
      }}
    >
      {children}
    </div>
  )
}

export function ChatMessageItem({
  variant,
  pending = false,
  avatarSrc,
  isOnline = false,
  author,
  authorTag = '',
  mentioned = false,
  time,
  groupedWithPrevious = false,
  groupedWithNext = false,
  onOpenMenu,
  onOpenUser,
  children,
}: {
  variant: ChatMessageVariant
  pending?: boolean
  avatarSrc: string
  isOnline?: boolean
  author: string
  authorTag?: string
  mentioned?: boolean
  time: string
  /** Same sender as the message before: hide avatar and name. */
  groupedWithPrevious?: boolean
  /** Same sender as the message after: the time shows on the last one. */
  groupedWithNext?: boolean
  /** Opens the menu of this message. */
  onOpenMenu?: (anchor: MessageMenuAnchor) => void
  /** Opens the sender's profile. */
  onOpenUser: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const className = [
    'chat-message',
    variant,
    pending ? 'pending' : '',
    mentioned ? 'mentioned' : '',
    groupedWithPrevious ? 'grouped' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className}>
      <button
        type="button"
        className="chat-avatar-wrap"
        onClick={onOpenUser}
        aria-label={t('chat.user.open', { name: author })}
        title={t('chat.user.open', { name: author })}
      >
        <SafeImage
          className="msg-avatar"
          src={avatarSrc}
          alt=""
          referrerPolicy="no-referrer"
        />
        {isOnline && <span className="chat-online-dot" aria-hidden="true" />}
      </button>
      <div className="msg-content">
        {!groupedWithPrevious && (
          <span className="message-header">
            <span className="message-author" translate="no">
              {author}
            </span>
            {authorTag && (
              <span className="message-author-tag" translate="no">
                {authorTag}
              </span>
            )}
          </span>
        )}
        {onOpenMenu ? (
          <ChatMessageTarget onOpenMenu={onOpenMenu}>
            {children}
          </ChatMessageTarget>
        ) : (
          children
        )}
        {!groupedWithNext && <span className="message-time">{time}</span>}
      </div>
    </div>
  )
}

export function ChatChannelNavItem({
  active = false,
  pinned = false,
  folded = false,
  unread = false,
  mentionUnread = false,
  mentionPreview = '',
  draft = '',
  title,
  menuClassName,
  onSelect,
  onTogglePin,
  onToggleFold,
  onRename,
  onLeave,
}: {
  active?: boolean
  pinned?: boolean
  folded?: boolean
  unread?: boolean
  mentionUnread?: boolean
  mentionPreview?: string
  draft?: string
  title: string
  menuClassName?: string
  onSelect?: () => void
  onTogglePin?: () => void
  onToggleFold?: () => void
  onRename?: () => void
  onLeave?: () => void
}) {
  const { t } = useI18n()
  const itemRef = useRef<HTMLDivElement>(null)
  const hasActions = Boolean(onTogglePin || onToggleFold || onRename || onLeave)

  useEffect(() => {
    if (active) itemRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const className = [
    'sidebar-nav-btn',
    active ? 'active' : '',
    pinned ? 'pinned' : '',
    unread ? 'unread' : '',
    mentionUnread ? 'mention-unread' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={itemRef}
      className={className}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return
        if (event.key !== 'Enter') return
        onSelect?.()
      }}
    >
      <span className="chat-channel-icon-wrap">
        <MessagesSquare size={16} />
        {unread ? (
          <span
            className="chat-channel-unread-dot"
            title={t('chat.unread')}
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="chat-channel-title">
        <span className="chat-channel-title-text" translate="no">
          {title}
        </span>
        {mentionUnread && (
          <span className="chat-channel-subtitle">
            <span className="chat-channel-mention-label">
              [{t('chat.mentionUnreadTag')}]
            </span>
            {mentionPreview && (
              <span className="chat-channel-preview" translate="no">
                {mentionPreview}
              </span>
            )}
          </span>
        )}
        {!mentionUnread && draft.trim() && (
          <span className="chat-channel-subtitle">
            <span className="chat-channel-mention-label">
              [{t('chat.draftTag')}]
            </span>
            <span className="chat-channel-preview" translate="no">
              {draft}
            </span>
          </span>
        )}
      </span>
      {hasActions && (
        <ActionMenu
          ariaLabel={t('chat.channelActions')}
          className="channel-actions-anchor"
          menuClassName={menuClassName}
          placement="bottom-end"
          items={[
            {
              key: 'pin',
              label: pinned ? t('chat.unpin') : t('chat.pin'),
              icon: pinned ? <PinOff size={16} /> : <Pin size={16} />,
              onSelect: () => onTogglePin?.(),
            },
            {
              key: 'fold',
              label: folded ? t('chat.unfold') : t('chat.fold'),
              icon: folded ? (
                <ArchiveRestore size={16} />
              ) : (
                <Archive size={16} />
              ),
              onSelect: () => onToggleFold?.(),
            },
            {
              key: 'rename',
              label: t('chat.rename'),
              icon: <Edit2 size={16} />,
              onSelect: () => onRename?.(),
            },
            {
              key: 'delete',
              label: t('chat.delete'),
              icon: <Trash2 size={16} />,
              onSelect: () => onLeave?.(),
            },
          ]}
          renderTrigger={triggerProps => (
            <button
              {...triggerProps}
              className="leave-channel-btn channel-actions-trigger"
              title={t('common.moreActions')}
              aria-label={t('common.moreActions')}
            >
              <MoreHorizontal size={16} />
            </button>
          )}
        />
      )}
    </div>
  )
}

export function ChatFoldedEntryItem({
  count,
  unread = false,
  mentionUnread = false,
  onSelect,
}: {
  count: number
  unread?: boolean
  mentionUnread?: boolean
  onSelect: () => void
}) {
  const { t } = useI18n()
  const className = [
    'sidebar-nav-btn',
    'chat-folded-entry',
    unread ? 'unread' : '',
    mentionUnread ? 'mention-unread' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button type="button" className={className} onClick={onSelect}>
      <span className="chat-channel-icon-wrap">
        <Archive size={16} />
        {unread ? (
          <span
            className="chat-channel-unread-dot"
            title={t('chat.unread')}
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="chat-channel-title">
        <span className="chat-channel-title-text">
          {t('chat.folded.title')}
        </span>
        {mentionUnread && (
          <span className="chat-channel-subtitle">
            <span className="chat-channel-mention-label">
              [{t('chat.mentionUnreadTag')}]
            </span>
          </span>
        )}
      </span>
      <span className="chat-folded-count">{count}</span>
    </button>
  )
}

export function ChatFoldedHeader({ onBack }: { onBack: () => void }) {
  const { t } = useI18n()
  return (
    <div className="chat-folded-header">
      <button
        type="button"
        className="btn btn-icon"
        onClick={onBack}
        title={t('chat.folded.back')}
        aria-label={t('chat.folded.back')}
      >
        <ArrowLeft size={16} />
      </button>
      <span className="chat-folded-header-title">{t('chat.folded.title')}</span>
    </div>
  )
}

export function ChannelMemberGrid({
  members,
  onSelect,
}: {
  members: ChannelMemberView[]
  onSelect: (id: string) => void
}) {
  const { t } = useI18n()

  if (members.length === 0) {
    return (
      <div className="ui-empty-inline channel-members-empty">
        {t('chat.noMembers')}
      </div>
    )
  }

  return (
    <div className="channel-members-grid">
      {members.map(member => (
        <button
          type="button"
          className="channel-member"
          key={member.id}
          onClick={() => onSelect(member.id)}
          title={t('chat.user.open', { name: member.name })}
        >
          <span className="channel-member-avatar-wrap">
            <SafeImage
              className="channel-member-avatar"
              src={member.avatarSrc}
              alt=""
              referrerPolicy="no-referrer"
            />
            {member.online && (
              <span className="chat-online-dot" aria-hidden="true" />
            )}
          </span>
          <span className="channel-member-name" translate="no">
            {member.name}
          </span>
          {member.tag && (
            <span className="channel-member-tag" translate="no">
              {member.tag}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

export function ChatComposer({
  message,
  placeholder,
  maxLength,
  disabled = false,
  isSendingMessage = false,
  isPublishingAttachment = false,
  attachmentButtonTitle,
  attachmentInputRef,
  inputRef,
  mentionMenu,
  attachmentMenuClassName,
  showAttachments = true,
  showVoiceRoom = true,
  onMessageChange,
  onSelectionChange,
  onCompositionChange,
  onComposerKeyDown,
  onSend,
  onOpenVoiceRoom,
  onSelectAttachmentFiles,
  onRecordVoiceMessage,
  voiceRecorder,
}: {
  message: string
  placeholder: string
  maxLength?: number
  disabled?: boolean
  isSendingMessage?: boolean
  isPublishingAttachment?: boolean
  attachmentButtonTitle?: string
  attachmentInputRef?: RefObject<HTMLInputElement | null>
  inputRef?: RefObject<HTMLTextAreaElement | null>
  mentionMenu?: ReactNode
  attachmentMenuClassName?: string
  /** Text-only composers (game chat) leave out the attachment menu. */
  showAttachments?: boolean
  showVoiceRoom?: boolean
  onMessageChange: (
    value: string,
    selectionStart?: number,
    selectionEnd?: number
  ) => void
  onSelectionChange?: (selectionStart: number, selectionEnd: number) => void
  onCompositionChange?: (isComposing: boolean) => void
  onComposerKeyDown?: (
    event: KeyboardEvent<HTMLTextAreaElement>
  ) => boolean | void
  onSend: () => void
  onOpenVoiceRoom?: () => void
  onSelectAttachmentFiles?: (files: File[] | null) => void
  /** Shows the microphone button. */
  onRecordVoiceMessage?: () => void
  /** Takes the place of the input while a voice message is recorded. */
  voiceRecorder?: ReactNode
}) {
  const { t } = useI18n()
  const toolsDisabled = disabled || isPublishingAttachment
  const sendDisabled = disabled || isSendingMessage || !message.trim()
  const attachmentTitle = attachmentButtonTitle || t('chat.attachment.add')

  function handleFileInput(
    event: ChangeEvent<HTMLInputElement>,
    onSelect?: (files: File[] | null) => void
  ) {
    const selectedFiles = event.currentTarget.files
      ? Array.from(event.currentTarget.files)
      : null
    onSelect?.(selectedFiles)
    event.currentTarget.value = ''
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (onComposerKeyDown?.(event)) return
    if (event.key !== 'Enter') return
    if (event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!sendDisabled) onSend()
  }

  function openAttachmentPicker(accept: string) {
    if (toolsDisabled) return
    const input = attachmentInputRef?.current
    if (!input) return
    input.accept = accept
    input.click()
  }

  if (voiceRecorder) {
    return <div className="chat-input-area">{voiceRecorder}</div>
  }

  return (
    <div className="chat-input-area">
      {showAttachments && (
        <>
          <input
            ref={attachmentInputRef}
            type="file"
            accept={DEFAULT_ATTACHMENT_ACCEPT}
            className="chat-file-input"
            onChange={event => handleFileInput(event, onSelectAttachmentFiles)}
          />
          <ActionMenu
            ariaLabel={t('chat.attachmentType')}
            placement="top-start"
            disabled={toolsDisabled}
            menuClassName={attachmentMenuClassName}
            items={[
              ...ATTACHMENT_MENU_OPTIONS.map(option => {
                const Icon = option.icon
                return {
                  key: option.key,
                  label: t(option.labelKey),
                  icon: <Icon size={16} />,
                  onSelect: () => openAttachmentPicker(option.accept),
                }
              }),
              ...(showVoiceRoom
                ? [
                    {
                      key: VOICE_MENU_OPTION.key,
                      label: t(VOICE_MENU_OPTION.labelKey),
                      icon: <Phone size={16} />,
                      onSelect: () => onOpenVoiceRoom?.(),
                    },
                  ]
                : []),
            ]}
            renderTrigger={triggerProps => (
              <button
                {...triggerProps}
                className="btn btn-circle chat-tool-btn"
                aria-label={attachmentTitle}
              >
                {isPublishingAttachment ? (
                  <Loader
                    size={18}
                    className="ui-spinner chat-attachment-spinner"
                  />
                ) : (
                  <Plus size={18} />
                )}
              </button>
            )}
          />
        </>
      )}
      {mentionMenu}
      <textarea
        ref={inputRef}
        className="textarea chat-composer-input"
        placeholder={placeholder}
        maxLength={maxLength}
        value={message}
        disabled={disabled}
        rows={1}
        onChange={event =>
          onMessageChange(
            event.target.value,
            event.target.selectionStart,
            event.target.selectionEnd
          )
        }
        onSelect={event =>
          onSelectionChange?.(
            event.currentTarget.selectionStart,
            event.currentTarget.selectionEnd
          )
        }
        onKeyUp={event =>
          onSelectionChange?.(
            event.currentTarget.selectionStart,
            event.currentTarget.selectionEnd
          )
        }
        onCompositionStart={() => onCompositionChange?.(true)}
        onCompositionEnd={event => {
          onCompositionChange?.(false)
          onSelectionChange?.(
            event.currentTarget.selectionStart,
            event.currentTarget.selectionEnd
          )
        }}
        onKeyDown={handleKeyDown}
      />
      {onRecordVoiceMessage && (
        <button
          type="button"
          className="btn btn-circle chat-tool-btn"
          onClick={onRecordVoiceMessage}
          disabled={toolsDisabled}
          aria-label={t('chat.voiceMessage.record')}
          title={t('chat.voiceMessage.record')}
        >
          <Mic size={18} />
        </button>
      )}
      <button
        type="button"
        className={
          isSendingMessage
            ? 'btn btn-circle btn-primary send-btn btn-loading'
            : 'btn btn-circle btn-primary send-btn'
        }
        onClick={onSend}
        disabled={sendDisabled}
        aria-label={t('chat.sendMessage')}
        aria-busy={isSendingMessage}
        title={t('chat.sendMessage')}
      >
        {isSendingMessage ? (
          <Loader size={18} className="ui-spinner" />
        ) : (
          <ArrowRight size={18} />
        )}
      </button>
    </div>
  )
}
