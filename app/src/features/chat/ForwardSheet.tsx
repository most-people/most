import { useRef, useState } from 'react'
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Check, MessageCircle } from 'lucide-react-native'
import { createClientMessageId } from '../../chat/chatProtocol'
import type { SignedEnvelope } from '../../chat/chatSigning'
import { useI18n } from '../../i18n'
import { BottomSheetCard, MostButton } from '../../ui/components'
import { FeedbackModalHost } from '../../ui/feedback'
import { useMostBoxTheme } from '../../ui/theme'
import { channelDisplayName, type JoinedChannel } from './conversationModel'

export type ForwardAttempt = {
  clientMessageId: string
  signed?: SignedEnvelope
}

type ForwardSheetProps = {
  channels: JoinedChannel[]
  /** What is forwarded, as the user sees it. */
  preview: string
  /** Resolves to whether it was sent. */
  onForward: (channel: string, attempt: ForwardAttempt) => Promise<boolean>
  onClose: () => void
}

export function ForwardSheet({
  channels,
  preview,
  onForward,
  onClose,
}: ForwardSheetProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme.colors)
  const [selected, setSelected] = useState('')
  const [sending, setSending] = useState(false)
  // Trying a channel again resends the same message, not a second one.
  const attempts = useRef(new Map<string, ForwardAttempt>())

  const forward = async () => {
    if (!selected || sending) return
    const attempt = attempts.current.get(selected) || {
      clientMessageId: createClientMessageId(),
    }
    attempts.current.set(selected, attempt)
    setSending(true)
    const sent = await onForward(selected, attempt)
    if (sent) onClose()
    else setSending(false)
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <BottomSheetCard style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('chat.forwardTo')}
          </Text>
          <Text numberOfLines={3} style={styles.preview}>
            {preview}
          </Text>
          <FlatList
            data={channels}
            keyExtractor={item => item.name}
            style={styles.list}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: item.name === selected }}
                onPress={() => setSelected(item.name)}
                style={styles.row}
              >
                <MessageCircle size={20} color={theme.colors.accent} />
                <Text numberOfLines={1} style={styles.name}>
                  {channelDisplayName(item)}
                </Text>
                {item.name === selected ? (
                  <Check size={20} color={theme.colors.accent} />
                ) : null}
              </Pressable>
            )}
          />
          <MostButton
            disabled={!selected || sending}
            onPress={() => void forward()}
            variant="primary"
          >
            {t('chat.forwardSend')}
          </MostButton>
          <MostButton onPress={onClose} variant="ghost">
            {t('common.cancel')}
          </MostButton>
        </BottomSheetCard>
      </View>
      <FeedbackModalHost />
    </Modal>
  )
}

function createStyles(colors: ReturnType<typeof useMostBoxTheme>['colors']) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: colors.overlay,
    },
    card: { gap: 12, maxHeight: '80%' },
    title: { color: colors.text, fontSize: 20, fontWeight: '700' },
    preview: {
      padding: 12,
      borderRadius: 8,
      backgroundColor: colors.surfaceSubtle,
      color: colors.textSecondary,
      fontSize: 14,
    },
    list: { flexShrink: 1 },
    row: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    name: { flex: 1, color: colors.text, fontSize: 16 },
  })
}
