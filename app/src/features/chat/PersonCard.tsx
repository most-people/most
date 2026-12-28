import { useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { ArrowLeft, Check, Copy, X } from 'lucide-react-native'
import {
  buildChatReport,
  CHAT_REPORT_REASONS,
  toShareableAttachment,
} from '../../../../server/src/core/chatReport.js'
import { getChatMessageKey, type ChatMessage } from '../../chat/chatProtocol'
import { useI18n } from '../../i18n'
import { MailTextReview } from '../../support/MailTextReview'
import { IconButton, MostButton, MostTextInput } from '../../ui/components'
import { useFeedback } from '../../ui/feedback'
import { useMostBoxTheme } from '../../ui/theme'
import { getMessageAttachment } from './attachmentModel'
import { ChatAvatar } from './ChatAvatar'

export type Person = { address: string; label: string; avatar?: string }

type ReportReason = keyof typeof CHAT_REPORT_REASONS
const REASONS = Object.keys(CHAT_REPORT_REASONS) as ReportReason[]

export type PersonCardProps = {
  person: Person
  isSelf: boolean
  blocked: boolean
  /** What people type to join; the report leaves a private one out. */
  channel: string
  /** This person's loaded messages in the channel, oldest first. */
  messages: ChatMessage[]
  onBlockedChange: (blocked: boolean) => void
  /** Leaves the card: closes its sheet, or returns to the list it is in. */
  onClose: () => void
}

/**
 * Who someone is, with blocking and reporting them. It is the content of a
 * sheet: iOS cannot open a second Modal over the channel info.
 */
export function PersonCard({
  person,
  isSelf,
  blocked,
  channel,
  messages,
  onBlockedChange,
  onClose,
}: PersonCardProps) {
  const { t, formatMessageTime } = useI18n()
  const { toast } = useFeedback()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme.colors)
  const [step, setStep] = useState<'card' | 'reason' | 'evidence' | 'review'>(
    'card'
  )
  const [reason, setReason] = useState<ReportReason>('harassment')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [note, setNote] = useState('')

  const goBack = () =>
    step === 'card'
      ? onClose()
      : setStep(
          step === 'review'
            ? 'evidence'
            : step === 'evidence'
              ? 'reason'
              : 'card'
        )

  const toggleMessage = (key: string) =>
    setSelected(previous => {
      const next = new Set(previous)
      if (!next.delete(key)) next.add(key)
      return next
    })

  const report =
    step === 'review'
      ? buildChatReport({
          channel,
          author: person.address,
          authorName: person.label,
          reason,
          messages: messages
            .filter(message => selected.has(getChatMessageKey(message)))
            .map(message => ({
              timestamp: Number(message.timestamp) || undefined,
              content: message.content,
              attachment: getMessageAttachment(message),
            })),
          note,
        })
      : null

  const blockRow = (
    <View>
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>{t('chat.blockUser')}</Text>
        <Switch
          accessibilityLabel={t('chat.blockUser')}
          value={blocked}
          onValueChange={onBlockedChange}
        />
      </View>
      <Text style={styles.hint}>{t('chat.blockUserHint')}</Text>
    </View>
  )

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        {step !== 'card' ? (
          <IconButton
            variant="ghost"
            accessibilityLabel={t('common.back')}
            onPress={goBack}
          >
            <ArrowLeft size={22} color={theme.colors.text} />
          </IconButton>
        ) : null}
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {step === 'card'
            ? t('chat.personInfo')
            : t('report.title', { name: person.label })}
        </Text>
        <IconButton
          variant="ghost"
          accessibilityLabel={t('common.close')}
          onPress={onClose}
        >
          <X size={22} color={theme.colors.text} />
        </IconButton>
      </View>

      {step === 'card' ? (
        <>
          <View style={styles.identity}>
            <ChatAvatar address={person.address} avatar={person.avatar} />
            <View style={styles.names}>
              <Text numberOfLines={2} style={styles.name}>
                {person.label}
              </Text>
              <Text selectable style={styles.address}>
                {person.address}
              </Text>
            </View>
            <IconButton
              variant="ghost"
              accessibilityLabel={t('chat.copyAddress')}
              onPress={() =>
                void Clipboard.setStringAsync(person.address)
                  .then(() => toast(t('chat.copied'), 'success'))
                  .catch(() => toast(t('app.clipboard.failed'), 'error'))
              }
            >
              <Copy size={18} color={theme.colors.text} />
            </IconButton>
          </View>
          {!isSelf ? (
            <>
              {blockRow}
              <MostButton onPress={() => setStep('reason')}>
                {t('chat.reportUser')}
              </MostButton>
            </>
          ) : null}
        </>
      ) : null}

      {step === 'reason' ? (
        <>
          <Text style={styles.question}>{t('report.reason.question')}</Text>
          <View>
            {REASONS.map(item => (
              <Pressable
                key={item}
                accessibilityRole="button"
                onPress={() => {
                  setReason(item)
                  setStep('evidence')
                }}
                style={({ pressed }) => [
                  styles.option,
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text style={styles.optionText}>
                  {t(`report.reason.${item}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      {step === 'evidence' ? (
        <>
          <Text style={messages.length ? styles.question : styles.hint}>
            {t(
              messages.length
                ? 'report.evidence.title'
                : 'report.evidence.empty'
            )}
          </Text>
          {messages.length ? (
            <ScrollView nestedScrollEnabled style={styles.evidence}>
              {[...messages].reverse().map(message => {
                const key = getChatMessageKey(message)
                const checked = selected.has(key)
                const attachment = getMessageAttachment(message)
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    onPress={() => toggleMessage(key)}
                    style={styles.option}
                  >
                    <View
                      style={[styles.check, checked ? styles.checked : null]}
                    >
                      {checked ? (
                        <Check size={14} color={theme.colors.onAccent} />
                      ) : null}
                    </View>
                    <Text numberOfLines={2} style={styles.optionText}>
                      {attachment
                        ? t('report.evidence.file', {
                            name: toShareableAttachment(attachment).fileName,
                          })
                        : message.content}
                    </Text>
                    {message.timestamp ? (
                      <Text style={styles.time}>
                        {formatMessageTime(message.timestamp)}
                      </Text>
                    ) : null}
                  </Pressable>
                )
              })}
            </ScrollView>
          ) : null}
          <MostTextInput
            accessibilityLabel={t('report.note')}
            placeholder={t('report.note')}
            value={note}
            onChangeText={setNote}
            maxLength={1000}
            multiline
            style={styles.note}
          />
          <MostButton variant="primary" onPress={() => setStep('review')}>
            {t('report.next')}
          </MostButton>
        </>
      ) : null}

      {report ? (
        <>
          <MailTextReview text={report} />
          <Text style={styles.hint}>{t('report.review.limit')}</Text>
          {blockRow}
        </>
      ) : null}
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useMostBoxTheme>['colors']) {
  return StyleSheet.create({
    content: { gap: 14 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { flex: 1, color: colors.text, fontSize: 20, fontWeight: '700' },
    identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    names: { flex: 1, gap: 4 },
    name: { color: colors.text, fontSize: 18, fontWeight: '600' },
    address: { color: colors.textMuted, fontSize: 12 },
    switchRow: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    switchLabel: { color: colors.text, fontSize: 16 },
    hint: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
    question: { color: colors.text, fontSize: 16 },
    option: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderStrong,
    },
    optionText: { flex: 1, color: colors.text, fontSize: 16 },
    pressed: { opacity: 0.6 },
    check: {
      width: 22,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.textMuted,
    },
    checked: { backgroundColor: colors.accent, borderColor: colors.accent },
    time: { color: colors.textMuted, fontSize: 12 },
    evidence: { maxHeight: 280 },
    note: { minHeight: 72, textAlignVertical: 'top' },
  })
}
