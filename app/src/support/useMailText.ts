import { Linking } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { buildCopiedMailHref } from '../../../server/src/core/chatReport.js'
import { useI18n } from '../i18n'
import { REPORT_EMAIL } from '../privacy/legalUrls'
import { useFeedback } from '../ui/feedback'

export type MailText = { subject: string; body: string }

/** Two ways to send a text to us; copying also works without an email app. */
export function useMailText() {
  const { t } = useI18n()
  const { alert, toast } = useFeedback()

  const copy = ({ body }: MailText) =>
    Clipboard.setStringAsync(body)
      .then(() => toast(t('chat.copied'), 'success'))
      .catch(() => toast(t('app.clipboard.failed'), 'error'))

  const openMail = async ({ subject, body }: MailText) => {
    // A long text does not fit in the link and is pasted instead.
    await Clipboard.setStringAsync(body).catch(() => {})
    const href = buildCopiedMailHref(subject, body, t('report.pasteHere'), {
      email: REPORT_EMAIL,
    })
    await Linking.openURL(href).catch(() =>
      toast(t('report.mailUnavailable', { email: REPORT_EMAIL }), 'error')
    )
  }

  /** Lets the user read the text and pick one of the two. */
  const offer = (title: string, text: MailText) =>
    alert(
      title,
      `${t('report.review.hint', { email: REPORT_EMAIL })}\n\n${text.body}`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('report.copy'), onPress: () => void copy(text) },
        { text: t('report.openMail'), onPress: () => void openMail(text) },
      ]
    )

  return { copy, openMail, offer }
}
