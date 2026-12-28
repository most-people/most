import { useState } from 'react'
import { Mail } from 'lucide-react'
import { CopyButton } from '~/components/CopyButton'
import { copyText } from '~/lib/copyText'
import { useI18n } from '~/lib/i18n'
import { buildCopiedMailHref } from '~server/src/core/chatReport.js'
import { REPORT_EMAIL } from '~server/src/core/reportEmail.js'

interface MailTextActionsProps {
  subject: string
  body: string
}

/**
 * Two ways to send a text to us. Without an email app the link opens nothing
 * and the browser does not say so, so the text is always copied as well.
 */
export function MailTextActions({ subject, body }: MailTextActionsProps) {
  const { t } = useI18n()
  const [mailCopied, setMailCopied] = useState(false)

  return (
    <>
      <label className="report-field">
        <span>{t('report.review.content')}</span>
        <textarea className="textarea report-preview" readOnly value={body} />
      </label>
      <div className="modal-actions">
        <a
          className="btn btn-secondary"
          href={buildCopiedMailHref(subject, body, t('report.pasteHere'))}
          onClick={() => {
            void copyText(body).then(
              () => setMailCopied(true),
              () => setMailCopied(false)
            )
          }}
        >
          <Mail size={16} />
          {t('report.openMail')}
        </a>
        <CopyButton
          text={body}
          label={t('report.copy')}
          className="btn btn-primary"
        />
      </div>
      {mailCopied && (
        <p className="report-hint" role="status">
          {t('report.openMail.hint', { email: REPORT_EMAIL })}
        </p>
      )}
    </>
  )
}
