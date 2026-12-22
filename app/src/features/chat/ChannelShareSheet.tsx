import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import { Copy, Share2 } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import { BottomSheetCard, MostButton, MostTextInput } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import { channelShareText, type JoinedChannel } from './conversationModel'
import { FeedbackModalHost } from '../../ui/feedback'

type ChannelShareSheetProps = {
  channel: JoinedChannel
  blockedUsers: Array<{ author: string; name: string }>
  onUnblock: (author: string) => void
  onSaveRemark: (remark: string) => Promise<void>
  onClose: () => void
}

export function ChannelShareSheet({
  channel,
  blockedUsers,
  onUnblock,
  onSaveRemark,
  onClose,
}: ChannelShareSheetProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme.colors)
  const [remark, setRemark] = useState(channel.remark)
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const name = channelShareText(channel)
  const run = async (share: boolean) => {
    if (working) return
    setWorking(true)
    setError('')
    try {
      if (share && Platform.OS !== 'web') {
        await Share.share({ message: name, title: `MostBox · ${name}` })
      } else if (share && typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ text: name, title: `MostBox · ${name}` })
      } else {
        await Clipboard.setStringAsync(name)
        setCopied(true)
      }
    } catch (nextError) {
      if (!(nextError instanceof Error && nextError.name === 'AbortError'))
        setError(t('chat.channelShareFailed'))
    } finally {
      setWorking(false)
    }
  }
  const saveRemark = async () => {
    if (working) return
    setWorking(true)
    setError('')
    try {
      await onSaveRemark(remark.trim())
      setRemark(remark.trim())
    } catch {
      setError(t('contacts.remarkSaveFailed'))
    } finally {
      setWorking(false)
    }
  }
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <SafeAreaView style={styles.fill}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            <BottomSheetCard>
              <Text accessibilityRole="header" style={styles.title}>
                {t('chat.channelInfo')}
              </Text>
              <Text selectable style={styles.name}>
                {name}
              </Text>
              <Text style={styles.hint}>{t('chat.channelShareHint')}</Text>
              {channel.public ? (
                <Text style={styles.publicNotice}>
                  {t('chat.details.publicNotice')}
                </Text>
              ) : null}
              {copied ? (
                <Text accessibilityRole="alert" style={styles.success}>
                  {t('chat.copied')}
                </Text>
              ) : null}
              {error ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              ) : null}
              <View style={styles.actions}>
                <Text style={styles.remark}>{t('contacts.rename')}</Text>
                <MostTextInput
                  accessibilityLabel={t('contacts.rename')}
                  value={remark}
                  onChangeText={setRemark}
                  editable={!working}
                  placeholder={t('contacts.renamePlaceholder')}
                  onSubmitEditing={() => void saveRemark()}
                />
                <MostButton
                  disabled={working || remark.trim() === channel.remark}
                  onPress={() => void saveRemark()}
                  variant="primary"
                >
                  {t('common.save')}
                </MostButton>
                <MostButton
                  disabled={working}
                  onPress={() => void run(false)}
                  icon={<Copy size={18} color={theme.colors.text} />}
                >
                  {t('chat.copyChannelName')}
                </MostButton>
                <MostButton
                  disabled={working}
                  onPress={() => void run(true)}
                  icon={<Share2 size={18} color={theme.colors.text} />}
                >
                  {t('chat.shareChannel')}
                </MostButton>
                {blockedUsers.length ? (
                  <>
                    <Text style={styles.remark}>{t('chat.blockedUsers')}</Text>
                    {blockedUsers.map(user => (
                      <View key={user.author} style={styles.blockedRow}>
                        <Text numberOfLines={1} style={styles.blockedName}>
                          {user.name || user.author}
                        </Text>
                        <MostButton onPress={() => onUnblock(user.author)}>
                          {t('chat.unblockUser')}
                        </MostButton>
                      </View>
                    ))}
                  </>
                ) : null}
                <MostButton variant="ghost" onPress={onClose}>
                  {t('common.close')}
                </MostButton>
              </View>
            </BottomSheetCard>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
      <FeedbackModalHost />
    </Modal>
  )
}

function createStyles(colors: ReturnType<typeof useMostBoxTheme>['colors']) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    fill: { flex: 1 },
    scroll: { flexGrow: 1, justifyContent: 'flex-end' },
    title: { color: colors.text, fontSize: 20, fontWeight: '700' },
    remark: { color: colors.text, fontSize: 17, marginTop: 16 },
    name: {
      color: colors.text,
      fontSize: 21,
      fontWeight: '600',
      marginVertical: 16,
    },
    hint: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
    publicNotice: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 8,
    },
    success: { color: colors.accent, marginTop: 12 },
    error: { color: colors.danger, marginTop: 12 },
    actions: { gap: 12, marginTop: 20 },
    blockedRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    blockedName: { flex: 1, color: colors.text, fontSize: 15 },
  })
}
