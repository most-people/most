const CHANNEL_MEMBER_JOINED_EVENT = 'channel.member.joined'

export function isChannelMemberJoinedSystemMessage(message) {
  return (
    message?.type === 'system' && message?.event === CHANNEL_MEMBER_JOINED_EVENT
  )
}

export function getChannelMessageKey(message) {
  const author = String(message?.author || '')
    .trim()
    .toLowerCase()
  const clientMessageId = String(message?.clientMessageId || '').trim()
  if (author && clientMessageId) {
    return `client:${author}:${clientMessageId}`
  }
  if (isChannelMemberJoinedSystemMessage(message) && author) {
    return `system:${CHANNEL_MEMBER_JOINED_EVENT}:${author}`
  }

  return String(
    message?.id ||
      [
        message?.author || '',
        message?.timestamp || '',
        message?.content || '',
      ].join('-')
  )
}

/**
 * The newest page of a channel, plus every older page down to `oldest`, the
 * timestamp the reader had already paged back to. Re-reading the whole range
 * also picks up messages that arrived late, in the middle of it.
 */
export async function readChannelHistoryRange(fetchPage, oldest = null) {
  let page = await fetchPage()
  let messages = page.messages
  while (
    oldest !== null &&
    page.nextCursor &&
    Number(page.messages[0]?.timestamp) > oldest
  ) {
    page = await fetchPage(page.nextCursor)
    messages = [...page.messages, ...messages]
  }
  return { messages, nextCursor: page.nextCursor || null }
}

export function dedupeChannelMessages(messages) {
  const seen = new Set()
  return messages.filter(message => {
    const key = getChannelMessageKey(message)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
