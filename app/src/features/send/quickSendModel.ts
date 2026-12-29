import type { QuickSendItem } from '../../mobileCore/types'

/** Formats Android and iOS both show; the name is all an item says. */
export function isPreviewableImage(fileName: string) {
  return /\.(?:png|jpe?g|gif|webp|bmp)$/i.test(fileName)
}

/** Time is shown once for items sent close together, as in chats. */
export function startsTimeGroup(
  item: Pick<QuickSendItem, 'sentAt'>,
  older?: Pick<QuickSendItem, 'sentAt'>
) {
  return (
    !older ||
    item.sentAt - older.sentAt >= 5 * 60 * 1000 ||
    new Date(item.sentAt).toDateString() !==
      new Date(older.sentAt).toDateString()
  )
}
