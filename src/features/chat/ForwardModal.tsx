import { useState } from 'react'
import { MessagesSquare, X } from 'lucide-react'
import { ModalOverlay } from '~/components/ui'
import type { Channel } from '~/lib/channelApi'
import { useI18n } from '~/lib/i18n'
import { getChannelKey, getChannelTitle } from './chatPageModel'

interface ForwardModalProps {
  channels: Channel[]
  /** What is forwarded, as the user sees it. */
  preview: string
  /** Resolves to whether it was sent. */
  onForward: (channel: Channel) => Promise<boolean>
  onClose: () => void
}

export function ForwardModal({
  channels,
  preview,
  onForward,
  onClose,
}: ForwardModalProps) {
  const { t } = useI18n()
  const [selectedKey, setSelectedKey] = useState('')
  const [isSending, setIsSending] = useState(false)
  const selected = channels.find(item => getChannelKey(item) === selectedKey)

  async function handleForward() {
    if (!selected || isSending) return
    setIsSending(true)
    try {
      if (await onForward(selected)) onClose()
    } finally {
      setIsSending(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="modal-header">
        <h3>{t('chat.forward.title')}</h3>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onClose}
          aria-label={t('common.close')}
        >
          <X size={18} />
        </button>
      </div>
      <p className="forward-preview" translate="no">
        {preview}
      </p>
      <div className="option-list" role="radiogroup">
        {channels.map(channel => {
          const key = getChannelKey(channel)
          return (
            <label className="option-row" key={key}>
              <input
                type="radio"
                name="forward-channel"
                checked={key === selectedKey}
                onChange={() => setSelectedKey(key)}
              />
              <MessagesSquare size={16} />
              <span className="option-row-text" translate="no">
                {getChannelTitle(channel)}
              </span>
            </label>
          )
        })}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!selected || isSending}
          onClick={() => void handleForward()}
        >
          {isSending ? t('chat.sending') : t('chat.forward.send')}
        </button>
      </div>
    </ModalOverlay>
  )
}
