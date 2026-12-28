import { useEffect, useState } from 'react'
import { MessageCircleQuestion } from 'lucide-react'

import packageJson from '../../package.json'
import { useI18n } from '~/lib/i18n'
import { CopyButton } from '~/components/CopyButton'
import { buildFeedbackReport } from '~/lib/report'
import { buildMailHref } from '~server/src/core/chatReport.js'
import { REPORT_EMAIL } from '~server/src/core/reportEmail.js'

interface FeedbackLinkProps {
  step?: string
  errorCode?: string
  size?: string
}

export function FeedbackLink({ step, errorCode, size }: FeedbackLinkProps) {
  const { t } = useI18n()
  // Pages are prerendered, where there is no browser to describe.
  const [system, setSystem] = useState('')
  useEffect(() => setSystem(navigator.userAgent), [])

  const { subject, body } = buildFeedbackReport({
    prompt: t('feedback.mailPrompt'),
    version: packageJson.version,
    system,
    step,
    errorCode,
    size,
  })

  return (
    <div className="feedback-link">
      <div className="feedback-link-actions">
        <a className="btn btn-secondary" href={buildMailHref(subject, body)}>
          <MessageCircleQuestion size={16} />
          {t('feedback.action')}
        </a>
        <CopyButton
          text={body}
          label={t('report.copy')}
          className="btn btn-secondary"
        />
      </div>
      <p>{t('feedback.hint', { email: REPORT_EMAIL })}</p>
    </div>
  )
}
