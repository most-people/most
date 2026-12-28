import { useMemo, useState } from 'react'
import { ArrowLeft, Flag, X } from 'lucide-react'
import { CopyButton } from '~/components/CopyButton'
import { MailTextActions } from '~/components/MailTextActions'
import { SafeImage } from '~/components/SafeImage'
import { ModalOverlay } from '~/components/ui'
import type { ChannelMessage } from '~/lib/channelApi'
import { getChannelMessageKey } from '~/lib/channelMessages.js'
import { useI18n } from '~/lib/i18n'
import {
  buildChatReport,
  CHAT_REPORT_REASONS,
  toShareableAttachment,
} from '~server/src/core/chatReport.js'
import { REPORT_EMAIL } from '~server/src/core/reportEmail.js'

type ReportReason = keyof typeof CHAT_REPORT_REASONS
const REASONS = Object.keys(CHAT_REPORT_REASONS) as ReportReason[]

interface ChatUserModalProps {
  user: { address: string; name: string; tag?: string; avatarSrc: string }
  isSelf: boolean
  blocked: boolean
  /** What people type to join; the report leaves a private one out. */
  channel: string
  /** This person's loaded messages in the channel, oldest first. */
  messages: ChannelMessage[]
  onBlockedChange: (blocked: boolean) => void
  onClose: () => void
}

/** Who someone is, with blocking and reporting them. */
export function ChatUserModal({
  user,
  isSelf,
  blocked,
  channel,
  messages,
  onBlockedChange,
  onClose,
}: ChatUserModalProps) {
  const { t, formatMessageTime } = useI18n()
  const [step, setStep] = useState<'card' | 'reason' | 'evidence' | 'review'>(
    'card'
  )
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [note, setNote] = useState('')
  const newestFirst = useMemo(() => [...messages].reverse(), [messages])
  const previousStep =
    step === 'review' ? 'evidence' : step === 'evidence' ? 'reason' : 'card'

  const blockSwitch = (
    <label className="setting-switch">
      <span>{t('chat.user.block')}</span>
      <input
        type="checkbox"
        role="switch"
        checked={blocked}
        onChange={event => onBlockedChange(event.target.checked)}
      />
    </label>
  )

  function toggleMessage(key: string) {
    setSelected(previous => {
      const next = new Set(previous)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  function renderReview() {
    if (!reason) return null
    const report = buildChatReport({
      channel,
      author: user.address,
      authorName: user.name,
      reason,
      messages: messages.filter(message =>
        selected.has(getChannelMessageKey(message))
      ),
      note,
    })
    return (
      <>
        <p className="report-hint">
          {t('report.review.hint', { email: REPORT_EMAIL })}
        </p>
        <MailTextActions subject={report.subject} body={report.body} />
        <p className="report-hint">{t('report.review.limit')}</p>
        {blockSwitch}
      </>
    )
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="chat-user-modal">
        <div className="modal-header">
          {step !== 'card' && (
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => setStep(previousStep)}
              aria-label={t('report.previous')}
              title={t('report.previous')}
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <h3>
            {step === 'card'
              ? t('chat.user.title')
              : t('report.title', { name: user.name })}
          </h3>
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>

        {step === 'card' && (
          <>
            <div className="chat-user-identity">
              <SafeImage
                className="chat-user-avatar"
                src={user.avatarSrc}
                alt=""
                referrerPolicy="no-referrer"
              />
              <div className="chat-user-names">
                <strong translate="no">{user.name}</strong>
                {user.tag && (
                  <span className="channel-member-tag" translate="no">
                    {user.tag}
                  </span>
                )}
              </div>
            </div>
            <div className="chat-user-address">
              <span translate="no">{user.address}</span>
              <CopyButton text={user.address} label={t('common.copy')} />
            </div>
            {!isSelf && (
              <>
                {blockSwitch}
                <p className="report-hint">{t('chat.user.blockHint')}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={() => setStep('reason')}
                >
                  <Flag size={16} />
                  {t('chat.user.report')}
                </button>
              </>
            )}
          </>
        )}

        {step === 'reason' && (
          <>
            <p className="report-question">{t('report.reason.question')}</p>
            <div className="option-list" role="radiogroup">
              {REASONS.map(item => (
                <label className="option-row" key={item}>
                  <input
                    type="radio"
                    name="report-reason"
                    checked={reason === item}
                    onChange={() => setReason(item)}
                  />
                  <span>{t(`report.reason.${item}`)}</span>
                </label>
              ))}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!reason}
                onClick={() => setStep('evidence')}
              >
                {t('report.next')}
              </button>
            </div>
          </>
        )}

        {step === 'evidence' && (
          <>
            {newestFirst.length > 0 ? (
              <>
                <p className="report-question">{t('report.evidence.title')}</p>
                <div className="option-list">
                  {newestFirst.map(message => {
                    const key = getChannelMessageKey(message)
                    return (
                      <label className="option-row" key={key}>
                        <input
                          type="checkbox"
                          checked={selected.has(key)}
                          onChange={() => toggleMessage(key)}
                        />
                        <span className="option-row-text" translate="no">
                          {message.attachment
                            ? t('report.evidence.file', {
                                name: toShareableAttachment(message.attachment)
                                  .fileName,
                              })
                            : message.content}
                        </span>
                        <span className="option-row-meta">
                          {formatMessageTime(message.timestamp)}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </>
            ) : (
              <p className="report-hint">{t('report.evidence.empty')}</p>
            )}
            <label className="report-field">
              <span>{t('report.note')}</span>
              <textarea
                className="textarea"
                rows={3}
                maxLength={1000}
                value={note}
                onChange={event => setNote(event.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setStep('review')}
              >
                {t('report.next')}
              </button>
            </div>
          </>
        )}

        {step === 'review' && renderReview()}
      </div>
    </ModalOverlay>
  )
}
