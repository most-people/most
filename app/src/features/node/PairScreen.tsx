import { useEffect, useMemo, useState, type ReactNode } from 'react'
import * as Clipboard from 'expo-clipboard'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  ClipboardPaste,
  Copy,
  Download,
  Link2,
  Radio,
  Send,
  Unlink,
  X,
} from 'lucide-react-native'
import { useI18n, type MessageKey } from '../../i18n'
import type {
  PairedDevice,
  PairingState,
  PairOffer,
  PairSession,
} from '../../mobileCore/types'
import { pairDeviceLabel } from '../../mobileCore/pairing'
import { useMostBoxTheme, type MostBoxTheme } from '../../ui/theme'
import { getGlassSurfaceStyle } from '../../ui/components'
import { useFeedback } from '../../ui/feedback'

type PairRole = 'host' | 'join'

type PairScreenProps = {
  pairing: PairingState | null
  ready: boolean
  onStart: (role: PairRole, code?: string) => Promise<unknown>
  onCancel: () => Promise<void>
  onPing: (publicKey: string) => Promise<number>
  /** Picks and publishes a file, then offers it; resolves to its name or null. */
  onSendFile: (publicKey: string) => Promise<string | null>
  onUnpair: (publicKey: string) => Promise<void>
  onAccept: (offer: PairOffer) => void
  onDecline: (offer: PairOffer) => Promise<void>
}

function formatBytes(size: number) {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

function sessionText(
  session: PairSession,
  t: (key: MessageKey, params?: Record<string, string | number>) => string
) {
  if (session.status === 'waiting') {
    return t(
      session.role === 'host' ? 'pair.status.waiting' : 'pair.status.joining'
    )
  }
  if (session.status === 'success') {
    return t('pair.status.success', {
      device: pairDeviceLabel(session.remotePublicKey || ''),
    })
  }
  return t(`pair.status.${session.status}` as MessageKey)
}

export function PairScreen({
  pairing,
  ready,
  onStart,
  onCancel,
  onPing,
  onSendFile,
  onUnpair,
  onAccept,
  onDecline,
}: PairScreenProps) {
  const { t } = useI18n()
  const { alert } = useFeedback()
  const theme = useMostBoxTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [role, setRole] = useState<PairRole>('host')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())
  const session = pairing?.session || null
  const waiting = session?.status === 'waiting'

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : t('pair.failed')
      )
    } finally {
      setBusy('')
    }
  }

  const remainingSeconds = session
    ? Math.max(
        0,
        Math.ceil((new Date(session.expiresAt).getTime() - now) / 1000)
      )
    : 0
  const disabled = !ready || Boolean(busy)

  const ping = (device: PairedDevice) =>
    run(`ping:${device.publicKey}`, async () => {
      const ms = await onPing(device.publicKey)
      setNotice(
        t('pair.pingResult', { device: pairDeviceLabel(device.publicKey), ms })
      )
    })

  const send = (device: PairedDevice) =>
    run(`send:${device.publicKey}`, async () => {
      const name = await onSendFile(device.publicKey)
      if (name) {
        setNotice(
          t('pair.sent', { name, device: pairDeviceLabel(device.publicKey) })
        )
      }
    })

  const unpair = (device: PairedDevice) => {
    alert(
      t('pair.unpair'),
      t('pair.unpairConfirm', { device: pairDeviceLabel(device.publicKey) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('pair.unpair'),
          style: 'destructive',
          onPress: () =>
            void run(`unpair:${device.publicKey}`, () =>
              onUnpair(device.publicKey)
            ),
        },
      ]
    )
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.hint}>{t('pair.subtitle')}</Text>
      {pairing?.localPublicKey ? (
        <Text style={styles.hint}>
          {t('pair.localDevice', {
            device: pairDeviceLabel(pairing.localPublicKey),
          })}
        </Text>
      ) : null}

      <View accessibilityRole="tablist" style={styles.segmented}>
        {(['host', 'join'] as const).map(item => {
          const selected = role === item
          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ disabled: waiting, selected }}
              disabled={waiting}
              key={item}
              onPress={() => setRole(item)}
              style={({ pressed }) => [
                styles.segment,
                selected ? styles.segmentActive : null,
                waiting ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.6}
                style={[
                  styles.segmentText,
                  selected ? styles.segmentTextActive : null,
                ]}
              >
                {t(item === 'host' ? 'pair.host' : 'pair.join')}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <View style={styles.primarySection}>
        {role === 'host' ? (
          session?.role === 'host' && waiting ? (
            <>
              <Text style={styles.fieldLabel}>{t('pair.code')}</Text>
              <Text
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.4}
                numberOfLines={1}
                selectable
                style={styles.code}
              >
                {session.code}
              </Text>
              <SecondaryButton
                disabled={false}
                icon={<Copy size={18} color={theme.colors.accent} />}
                label={t('common.copy')}
                onPress={() => void Clipboard.setStringAsync(session.code)}
                styles={styles}
              />
            </>
          ) : (
            <PrimaryButton
              busy={busy === 'session'}
              disabled={disabled}
              label={t('pair.host')}
              onPress={() =>
                void run('session', async () => {
                  await onStart('host')
                })
              }
              styles={styles}
              theme={theme}
            />
          )
        ) : (
          <>
            <Text style={styles.fieldLabel}>{t('pair.code')}</Text>
            <View style={styles.codeInputRow}>
              <TextInput
                accessibilityLabel={t('pair.code')}
                editable={!waiting}
                keyboardType="number-pad"
                maxFontSizeMultiplier={1.4}
                maxLength={6}
                onChangeText={value =>
                  setCode(value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="000000"
                placeholderTextColor={theme.colors.textMuted}
                returnKeyType="done"
                style={styles.codeInput}
                value={
                  session?.role === 'join' && waiting ? session.code : code
                }
              />
              <Pressable
                accessibilityLabel={t('pair.paste')}
                accessibilityRole="button"
                disabled={waiting}
                onPress={async () => {
                  const value = (await Clipboard.getStringAsync()).trim()
                  setCode(value.replace(/\D/g, '').slice(0, 6))
                }}
                style={({ pressed }) => [
                  styles.pasteButton,
                  waiting ? styles.disabled : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <ClipboardPaste size={20} color={theme.colors.accent} />
              </Pressable>
            </View>
            {!(session?.role === 'join' && waiting) ? (
              <PrimaryButton
                busy={busy === 'session'}
                disabled={disabled || !/^\d{6}$/.test(code)}
                label={t('pair.start')}
                onPress={() =>
                  void run('session', async () => {
                    await onStart('join', code)
                  })
                }
                styles={styles}
                theme={theme}
              />
            ) : null}
          </>
        )}

        {session && session.role === role ? (
          <View style={styles.statusRow}>
            {waiting ? (
              <ActivityIndicator color={theme.colors.accent} size="small" />
            ) : null}
            <Text
              style={[
                styles.statusText,
                session.status === 'success' ? styles.success : null,
                session.status === 'failed' || session.status === 'expired'
                  ? styles.danger
                  : null,
              ]}
            >
              {sessionText(session, t)}
              {waiting ? ` ${remainingSeconds}s` : ''}
            </Text>
            {waiting ? (
              <Pressable
                accessibilityLabel={t('common.cancel')}
                accessibilityRole="button"
                onPress={() => void run('session', onCancel)}
                style={({ pressed }) => [
                  styles.iconButton,
                  pressed ? styles.pressed : null,
                ]}
              >
                <X size={18} color={theme.colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {pairing && pairing.offers.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {t('pair.offers')}
          </Text>
          {pairing.offers.map(offer => (
            <View key={offer.id} style={styles.row}>
              <View style={styles.rowText}>
                <Text numberOfLines={2} style={styles.rowTitle}>
                  {offer.fileName}
                </Text>
                <Text style={styles.hint}>
                  {t('pair.offerFrom', {
                    device: pairDeviceLabel(offer.from),
                    size: formatBytes(offer.size),
                  })}
                </Text>
              </View>
              <View style={styles.rowActions}>
                <SecondaryButton
                  disabled={Boolean(busy)}
                  icon={<Download size={18} color={theme.colors.accent} />}
                  label={t('pair.accept')}
                  onPress={() => onAccept(offer)}
                  styles={styles}
                />
                <SecondaryButton
                  disabled={Boolean(busy)}
                  icon={<X size={18} color={theme.colors.textSecondary} />}
                  label={t('pair.decline')}
                  onPress={() =>
                    void run(`offer:${offer.id}`, () => onDecline(offer))
                  }
                  styles={styles}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t('pair.devices')}
        </Text>
        {pairing && pairing.devices.length === 0 ? (
          <Text style={styles.hint}>{t('pair.devicesEmpty')}</Text>
        ) : null}
        {pairing?.devices.map(device => (
          <View key={device.publicKey} style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>
                {pairDeviceLabel(device.publicKey)}
              </Text>
              <Text style={device.online ? styles.success : styles.hint}>
                {t(device.online ? 'pair.online' : 'pair.offline')}
              </Text>
            </View>
            <View style={styles.rowActions}>
              <SecondaryButton
                disabled={disabled || !device.online}
                icon={
                  busy === `send:${device.publicKey}` ? (
                    <ActivityIndicator
                      color={theme.colors.accent}
                      size="small"
                    />
                  ) : (
                    <Send size={18} color={theme.colors.accent} />
                  )
                }
                label={t('pair.sendFile')}
                onPress={() => void send(device)}
                styles={styles}
              />
              <SecondaryButton
                disabled={disabled || !device.online}
                icon={<Radio size={18} color={theme.colors.accent} />}
                label={t('pair.ping')}
                onPress={() => void ping(device)}
                styles={styles}
              />
              <SecondaryButton
                disabled={disabled}
                icon={<Unlink size={18} color={theme.colors.danger} />}
                label={t('pair.unpair')}
                onPress={() => unpair(device)}
                styles={styles}
              />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

type PairStyles = ReturnType<typeof createStyles>

function PrimaryButton({
  busy,
  disabled,
  label,
  onPress,
  styles,
  theme,
}: {
  busy: boolean
  disabled: boolean
  label: string
  onPress: () => void
  styles: PairStyles
  theme: MostBoxTheme
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        disabled ? styles.disabled : null,
        pressed ? styles.primaryButtonPressed : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={theme.colors.onAccent} size="small" />
      ) : (
        <Link2 size={19} color={theme.colors.onAccent} />
      )}
      <Text maxFontSizeMultiplier={1.8} style={styles.primaryButtonText}>
        {label}
      </Text>
    </Pressable>
  )
}

function SecondaryButton({
  disabled,
  icon,
  label,
  onPress,
  styles,
}: {
  disabled: boolean
  icon: ReactNode
  label: string
  onPress: () => void
  styles: PairStyles
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        disabled ? styles.disabled : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {icon}
      <Text maxFontSizeMultiplier={1.6} style={styles.secondaryButtonText}>
        {label}
      </Text>
    </Pressable>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  return StyleSheet.create({
    content: {
      gap: 18,
      paddingBottom: 40,
      paddingHorizontal: 20,
      paddingTop: 12,
    },
    hint: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    segmented: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.glassSubtle,
      borderRadius: 12,
      flexDirection: 'row',
      padding: 3,
    },
    segment: {
      alignItems: 'center',
      borderRadius: 6,
      flex: 1,
      justifyContent: 'center',
      minHeight: 40,
      paddingHorizontal: 8,
    },
    segmentActive: { backgroundColor: colors.accentSoft },
    segmentText: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '600',
    },
    segmentTextActive: { color: colors.text },
    primarySection: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      gap: 14,
      padding: 16,
    },
    fieldLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      textAlign: 'center',
    },
    code: {
      color: colors.text,
      fontSize: 46,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      letterSpacing: 0,
      lineHeight: 54,
      textAlign: 'center',
    },
    codeInputRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    codeInput: {
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      color: colors.text,
      flex: 1,
      fontSize: 32,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      height: 58,
      letterSpacing: 0,
      paddingHorizontal: 12,
      textAlign: 'center',
    },
    pasteButton: {
      alignItems: 'center',
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      height: 48,
      justifyContent: 'center',
      width: 48,
      backgroundColor: colors.glassSubtle,
    },
    primaryButton: {
      alignItems: 'center',
      backgroundColor: colors.accent,
      borderColor: colors.accent,
      borderRadius: radii.medium,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: 16,
    },
    primaryButtonPressed: { backgroundColor: colors.accentPressed },
    primaryButtonText: {
      color: colors.onAccent,
      flexShrink: 1,
      fontSize: 15,
      fontWeight: '700',
      textAlign: 'center',
    },
    secondaryButton: {
      alignItems: 'center',
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      flex: 1,
      gap: 6,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    secondaryButtonText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: '600',
      textAlign: 'center',
    },
    statusRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    statusText: { color: colors.text, flex: 1, fontSize: 14 },
    iconButton: {
      alignItems: 'center',
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    section: { gap: 10 },
    sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    row: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      gap: 12,
      padding: 14,
    },
    rowText: { gap: 4 },
    rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
    rowActions: { flexDirection: 'row', gap: 8 },
    success: { color: colors.success, fontSize: 13 },
    danger: { color: colors.danger },
    notice: { color: colors.success, fontSize: 13 },
    error: { color: colors.danger, fontSize: 13 },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.4 },
  })
}
