import { useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { ModalSafeAreaView } from '../../ui/AppSafeAreaProvider'
import * as Clipboard from 'expo-clipboard'
import { Check, Copy, X } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import {
  BottomSheetCard,
  IconButton,
  MostButton,
  MostTextInput,
} from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import { channelShareText, type JoinedChannel } from './conversationModel'
import { toChannelName } from '../../chat/channelName'
import type { ChannelMember } from './memberModel'
import { ChatAvatar } from './ChatAvatar'
import { FeedbackModalHost } from '../../ui/feedback'
import { PersonCard, type Person, type PersonCardProps } from './PersonCard'

const COPIED_RESET_MS = 2000

type ChannelShareSheetProps = {
  channel: JoinedChannel
  members: ChannelMember[]
  membersFailed: boolean
  ownAddress: string
  blockedUsers: Array<{ author: string; name: string }>
  onUnblock: (author: string) => void
  /** Everything about a person except how to leave their card. */
  getPersonProps: (person: Person) => Omit<PersonCardProps, 'onClose'>
  onSaveRemark: (remark: string) => Promise<void>
  onClose: () => void
}

export function ChannelShareSheet({
  channel,
  members,
  membersFailed,
  ownAddress,
  blockedUsers,
  onUnblock,
  getPersonProps,
  onSaveRemark,
  onClose,
}: ChannelShareSheetProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme.colors)
  const [remark, setRemark] = useState(channel.remark)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [person, setPerson] = useState<Person | null>(null)
  const [copyError, setCopyError] = useState('')
  const [remarkError, setRemarkError] = useState('')
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const name = channelShareText(channel)

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current)
    },
    []
  )

  const copyName = async () => {
    setCopyError('')
    try {
      await Clipboard.setStringAsync(name)
      setCopied(true)
      if (copiedTimer.current) clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => setCopied(false), COPIED_RESET_MS)
    } catch {
      setCopyError(t('app.clipboard.failed'))
    }
  }
  const saveRemark = async () => {
    if (saving) return
    setSaving(true)
    setRemarkError('')
    try {
      await onSaveRemark(remark.trim())
      setRemark(remark.trim())
    } catch {
      setRemarkError(t('contacts.remarkSaveFailed'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      transparent
      animationType="slide"
      onRequestClose={person ? () => setPerson(null) : onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <ModalSafeAreaView style={styles.fill}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            {person ? (
              <BottomSheetCard>
                <PersonCard
                  {...getPersonProps(person)}
                  onClose={() => setPerson(null)}
                />
              </BottomSheetCard>
            ) : (
              <BottomSheetCard>
                <View style={styles.header}>
                  <Text accessibilityRole="header" style={styles.title}>
                    {t('chat.channelInfo')}
                  </Text>
                  <IconButton
                    variant="ghost"
                    accessibilityLabel={t('common.close')}
                    onPress={onClose}
                  >
                    <X size={22} color={theme.colors.text} />
                  </IconButton>
                </View>

                <Text style={styles.sectionLabel}>
                  {t('chat.channelInfo.channelId')}
                </Text>
                <View style={styles.nameRow}>
                  <Text selectable style={styles.name}>
                    {name}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      copied ? 'chat.copied' : 'chat.copyChannelName'
                    )}
                    onPress={() => void copyName()}
                    style={({ pressed }) => [
                      styles.copyButton,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    {copied ? (
                      <Check size={16} color={theme.colors.accent} />
                    ) : (
                      <Copy size={16} color={theme.colors.accent} />
                    )}
                    <Text style={styles.copyLabel}>
                      {t(copied ? 'chat.copied' : 'common.copy')}
                    </Text>
                  </Pressable>
                </View>
                {toChannelName(channel.handle) !== channel.handle ? (
                  <Text style={styles.hint}>
                    {t('chat.channelInfo.channelName', {
                      name: toChannelName(channel.handle),
                    })}
                  </Text>
                ) : null}
                {copyError ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {copyError}
                  </Text>
                ) : null}
                <Text style={styles.hint}>
                  {t(
                    channel.public
                      ? 'chat.channelInfo.publicHint'
                      : 'chat.channelInfo.privateHint'
                  )}
                </Text>

                <Text style={styles.sectionLabel}>
                  {t('chat.channelInfo.remark')}
                </Text>
                <View style={styles.remarkRow}>
                  <MostTextInput
                    accessibilityLabel={t('chat.channelInfo.remark')}
                    value={remark}
                    onChangeText={setRemark}
                    editable={!saving}
                    placeholder={t('chat.channelInfo.remarkPlaceholder')}
                    onSubmitEditing={() => void saveRemark()}
                    style={styles.remarkInput}
                  />
                  <MostButton
                    disabled={saving || remark.trim() === channel.remark}
                    onPress={() => void saveRemark()}
                    variant="primary"
                  >
                    {t('common.save')}
                  </MostButton>
                </View>
                {remarkError ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {remarkError}
                  </Text>
                ) : null}

                <Text style={styles.sectionLabel}>
                  {t('chat.members', { count: members.length })}
                </Text>
                {membersFailed ? (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {t('chat.members.failed')}
                  </Text>
                ) : null}
                {members.length ? (
                  <ScrollView
                    nestedScrollEnabled
                    style={styles.members}
                    contentContainerStyle={styles.blockedList}
                  >
                    {members.map(member => (
                      <Pressable
                        key={member.address}
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.openPerson', {
                          name: member.label,
                        })}
                        onPress={() => setPerson(member)}
                        style={styles.blockedRow}
                      >
                        <ChatAvatar
                          address={member.address}
                          avatar={member.avatar}
                        />
                        <Text numberOfLines={1} style={styles.blockedName}>
                          {member.label}
                          {member.address === ownAddress.toLowerCase()
                            ? ` (${t('chat.members.you')})`
                            : ''}
                        </Text>
                        {member.online ? (
                          <Text style={styles.online}>
                            {t('chat.members.online')}
                          </Text>
                        ) : null}
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={styles.hint}>{t('chat.members.empty')}</Text>
                )}

                {blockedUsers.length ? (
                  <>
                    <Text style={styles.sectionLabel}>
                      {t('chat.blockedUsers')}
                    </Text>
                    <View style={styles.blockedList}>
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
                    </View>
                  </>
                ) : null}
              </BottomSheetCard>
            )}
          </ScrollView>
        </ModalSafeAreaView>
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: { color: colors.text, fontSize: 20, fontWeight: '700' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    name: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '600' },
    copyButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.accent,
    },
    copyLabel: { color: colors.accent, fontSize: 14, fontWeight: '600' },
    pressed: { opacity: 0.7 },
    hint: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginTop: 8,
    },
    sectionLabel: {
      color: colors.textMuted,
      fontSize: 14,
      marginTop: 24,
      marginBottom: 8,
    },
    remarkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    remarkInput: { flex: 1 },
    error: { color: colors.danger, fontSize: 13, marginTop: 6 },
    members: { maxHeight: 260 },
    online: { color: colors.accent, fontSize: 13 },
    blockedList: { gap: 8 },
    blockedRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    blockedName: { flex: 1, color: colors.text, fontSize: 15 },
  })
}
