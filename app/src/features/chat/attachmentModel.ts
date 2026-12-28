import {
  normalizeChatAttachment,
  type ChatAttachment,
  type ChatMessage,
} from '../../chat/chatProtocol'
import { parseIncomingMostLink } from '../../mobileCore/protocol'
import { parseIncomingWebShareLink } from '../../mobileCore/shareLink'
import type { MobileHolding, MobileTransfer } from '../../mobileCore/types'

export function getMessageAttachment(
  message: Pick<ChatMessage, 'attachment' | 'content'>
): ChatAttachment | null {
  try {
    if (message.attachment) return normalizeChatAttachment(message.attachment)
    const intent =
      parseIncomingMostLink(message.content) ||
      parseIncomingWebShareLink(message.content)
    return intent ? { kind: 'file', ...intent } : null
  } catch {
    return null
  }
}

export function getAttachmentState(
  cid: string,
  holdings: MobileHolding[],
  transfers: MobileTransfer[]
) {
  const holding = holdings.find(
    item => item.cid === cid && item.localAvailable === true
  )
  if (holding)
    return { status: 'available' as const, holding, transfer: undefined }
  const downloads = transfers.filter(
    item => item.cid === cid && item.kind === 'download'
  )
  const transfer =
    downloads.find(item => item.status === 'running') || downloads[0]
  const status =
    transfer?.status === 'running'
      ? 'running'
      : transfer?.status === 'failed'
        ? 'failed'
        : 'ready'
  return { status, holding: undefined, transfer }
}

/** Images and voice up to this size are received without a tap. */
export const AUTO_RECEIVE_MAX_BYTES = 2 * 1024 * 1024

/**
 * Whether a chat image or voice message should be received on its own, as
 * chat apps do: small, of a known size, not here yet, and not already being
 * received or failed (a failed one waits for the user's retry).
 */
export function shouldAutoReceiveAttachment(
  attachment: ChatAttachment,
  state: ReturnType<typeof getAttachmentState>
) {
  if (attachment.kind !== 'image' && attachment.kind !== 'audio') return false
  const size = Number(attachment.size)
  if (!Number.isFinite(size) || size < 0 || size > AUTO_RECEIVE_MAX_BYTES)
    return false
  return state.status === 'ready' && !state.transfer
}

export function formatAttachmentSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`
  if (size < 1024 * 1024 * 1024)
    return `${(size / (1024 * 1024)).toFixed(1)} MiB`
  return `${(size / (1024 * 1024 * 1024)).toFixed(1)} GiB`
}
