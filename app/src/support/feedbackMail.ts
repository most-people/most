import type { MobileTransfer } from '../mobileCore/types'
import { getTransferDisplayMessage } from '../ui/presentation'
import type { MailText } from './useMailText'

/**
 * A problem report the user reviews and sends. It carries no file name, link or
 * account. A raw error can quote a file name or path, so only the general
 * description of a failure goes in.
 */
export function buildFeedbackReport({
  appName,
  version,
  system,
  node,
  prompt,
  transfer,
}: {
  appName: string
  version: string
  system: string
  node: 'built-in' | 'remote'
  prompt: string
  transfer?: MobileTransfer
}): MailText {
  const lines = [
    `App: ${appName} ${version}`,
    `System: ${system}`,
    `Node: ${node}`,
  ]
  if (transfer) {
    lines.push(
      `Step: ${transfer.kind} ${transfer.status}, ${Math.round(transfer.progress)}%`,
      `Error: ${getTransferDisplayMessage(transfer.message, 'failed', 'en')}`
    )
    if (transfer.totalBytes) lines.push(`Size: ${transfer.totalBytes} bytes`)
  }
  return {
    subject: `${appName} feedback${transfer ? `: ${transfer.kind} ${transfer.status}` : ''}`,
    body: [prompt, '', '', '---', ...lines].join('\n'),
  }
}
