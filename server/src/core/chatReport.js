import { isChannelCredential } from './chatRoom.js'
import { REPORT_EMAIL } from './reportEmail.js'

/** In the order they are offered; the text is what the report says. */
export const CHAT_REPORT_REASONS = {
  harassment: 'Harassment',
  fraud: 'Fraud or scam',
  explicit: 'Sexual or violent content',
  infringement: 'Infringement',
  other: 'Other',
}

// Windows and some mail apps drop a longer mailto link without any message.
const MAX_MAIL_HREF_LENGTH = 2000

/** @returns {string} */
export function buildMailHref(subject, body, { email = REPORT_EMAIL } = {}) {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/**
 * Like `buildMailHref`, but a text too long for a link is replaced by
 * `pasteHint`: the caller copies the text first, for the user to paste.
 *
 * @returns {string}
 */
export function buildCopiedMailHref(subject, body, pasteHint, options = {}) {
  const href = buildMailHref(subject, body, options)
  return href.length > MAX_MAIL_HREF_LENGTH
    ? buildMailHref(subject, pasteHint, options)
    : href
}

/**
 * The attachment to pass on outside its channel. The web page names a chat
 * file `chat-file/<channel ID>/<name>`, and a private channel's ID is what
 * lets people join, so only the name itself may leave.
 *
 * @template {{ cid: string, fileName: string, link: string }} T
 * @param {T} attachment
 * @returns {T}
 */
export function toShareableAttachment(attachment) {
  const fileName =
    String(attachment.fileName || '')
      .split('/')
      .pop() || attachment.cid
  return {
    ...attachment,
    fileName,
    link: `most://${attachment.cid}?filename=${encodeURIComponent(fileName)}`,
  }
}

/**
 * A report about one person, for the user to review and send.
 *
 * @param {{
 *   channel: string,
 *   author: string,
 *   authorName?: string,
 *   reason: keyof typeof CHAT_REPORT_REASONS,
 *   messages?: Array<{
 *     timestamp?: number,
 *     content?: string,
 *     attachment?: { cid: string, fileName: string, link: string } | null,
 *   }>,
 *   note?: string,
 * }} input
 * @returns {{ subject: string, body: string }}
 */
export function buildChatReport({
  channel,
  author,
  authorName = '',
  reason,
  messages = [],
  note = '',
}) {
  const id = String(channel || '')
    .trim()
    .toLowerCase()
  const isPrivate = isChannelCredential(id)
  const channelLabel = isPrivate ? 'private channel' : `#${id}`
  const quoted = messages.map(({ timestamp, content, attachment }) => {
    const time = timestamp ? `[${new Date(timestamp).toISOString()}] ` : ''
    return `${time}${attachment ? toShareableAttachment(attachment).link : content || ''}`
  })
  const body = [
    `Channel: ${channelLabel}`,
    `Reported user: ${authorName ? `${authorName} (${author})` : author}`,
    `Reason: ${CHAT_REPORT_REASONS[reason]}`,
    '',
    `Messages (${quoted.length}):`,
    ...quoted,
    ...(note.trim() ? ['', 'Note:', note.trim()] : []),
  ].join('\n')
  return {
    subject: `MostBox report: ${channelLabel}`,
    // Someone may have pasted the invite link into the chat.
    body: isPrivate
      ? body.replace(new RegExp(id, 'gi'), '[private channel ID]')
      : body,
  }
}
