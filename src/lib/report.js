import { REPORT_EMAIL } from '../../server/src/core/reportEmail.js'
import { isChannelCredential } from '../../server/src/core/chatRoom.js'

export function buildReportMailto(subject, lines) {
  return `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`
}

/** Same content as the mobile app's message report. */
export function buildMessageReportMailto({
  channel,
  author,
  authorName = '',
  timestamp,
  content = '',
  attachmentLink = '',
}) {
  // A private channel's ID is what lets people join: never put it in an email.
  const channelLabel = isChannelCredential(channel)
    ? 'private channel'
    : `#${channel}`
  const lines = [
    `Channel: ${channelLabel}`,
    `Sender: ${authorName} (${author})`,
    timestamp ? `Time: ${new Date(timestamp).toISOString()}` : '',
    `Message: ${content}`,
    attachmentLink ? `Attachment: ${attachmentLink}` : '',
  ].filter(Boolean)

  return buildReportMailto(`MostBox report: ${channelLabel}`, [
    ...lines,
    '',
    'Reason:',
  ])
}
