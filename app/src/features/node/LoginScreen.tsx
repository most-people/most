import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { ArrowRight, Eye, EyeOff, LogIn } from 'lucide-react-native'
import type { MostBoxMobileClient } from '../../mobileCore/types'
import { useI18n } from '../../i18n'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import { isPasswordShort } from '../../remoteNode/identity'
import { AvatarSvg } from '../../ui/AvatarSvg'
import {
  MostButton,
  MostTextInput,
  getGlassSurfaceStyle,
} from '../../ui/components'
import { getFriendlyRemoteConnectionError } from '../../ui/presentation'
import { accountAvatarXml } from '../../ui/styleAvatar'
import { type MostBoxTheme, useMostBoxTheme } from '../../ui/theme'
// The same default avatar as the desktop web sign-in page (public/avatar.png).
import DEFAULT_AVATAR from '../../../assets/avatar.png'

type LoginScreenProps = {
  client: MostBoxMobileClient
  /** Host of the connected node, shown with a way to change it. */
  nodeHost: string
  onChangeNode: () => void
  /** Shown on its own: adds the page title the app header gives otherwise. */
  standalone?: boolean
  onSignedIn?: () => void
}

function shortAddress(value: string) {
  if (value.length <= 18) return value
  return `${value.slice(0, 10)}...${value.slice(-6)}`
}

/** Lets the spinner paint before key derivation blocks the JS thread. */
function afterPaint() {
  return new Promise<void>(resolve =>
    requestAnimationFrame(() => setTimeout(resolve, 0))
  )
}

async function countGuestItems(client: MostBoxMobileClient) {
  const { node, holdings } = client.getSnapshot()
  if (!node.guest) return null
  const files = holdings.length
  // A node that does not answer must not hide that a merge follows.
  const groups = await client.listChannels?.().then(
    channels => channels.length,
    () => undefined
  )
  return groups === 0 && files === 0 ? null : { groups, files }
}

/**
 * Two-step sign-in, shared by the web and native apps. "Next" shows the avatar
 * and address the credentials derive; "Sign in" then signs in with them.
 * Laid out like ConnectScreen.
 */
export function LoginScreen({
  client,
  nodeHost,
  onChangeNode,
  standalone = false,
  onSignedIn,
}: LoginScreenProps) {
  const { locale, t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [previewAddress, setPreviewAddress] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  /** What signing in would move out of the guest; null when nothing would. */
  const [guestItems, setGuestItems] = useState<{
    groups?: number
    files: number
  } | null>(null)
  const requestRef = useRef(0)
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const avatarXml = useMemo(
    () => (previewAddress ? accountAvatarXml(previewAddress) : null),
    [previewAddress]
  )

  const resetPreview = () => {
    requestRef.current += 1
    setPreviewAddress('')
    setLoading(false)
    setError('')
  }

  const preview = async () => {
    if (!username.trim() || !password) {
      setError(t('node.login.credentialsRequired'))
      return
    }
    const request = ++requestRef.current
    setLoading(true)
    setError('')
    try {
      await afterPaint()
      const address = await client.previewAddress({ username, password })
      const items = await countGuestItems(client)
      if (request !== requestRef.current) return
      setGuestItems(items)
      setPreviewAddress(address)
    } catch (nextError) {
      if (request === requestRef.current)
        setError(getFriendlyRemoteConnectionError(nextError, locale))
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }

  const signIn = async () => {
    setLoading(true)
    setError('')
    try {
      await afterPaint()
      await client.signIn({ username, password })
      // On the web the app leaves this page on its own.
      if (mountedRef.current) onSignedIn?.()
    } catch (nextError) {
      setError(getFriendlyRemoteConnectionError(nextError, locale))
      setLoading(false)
    }
  }

  const submit = () => {
    if (loading) return
    if (previewAddress) void signIn()
    else void preview()
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.fill}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          {standalone ? (
            <Text accessibilityRole="header" style={styles.heroTitle}>
              {t('node.account.signIn')}
            </Text>
          ) : null}
          <Text style={styles.heroDesc}>{t('node.login.desc')}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.statusRow}>
            <View style={styles.statusDot} />
            <View style={styles.statusText}>
              <Text style={styles.statusLabel}>
                {t('connect.status.connected')}
              </Text>
              <Text numberOfLines={1} style={styles.statusHost}>
                {nodeHost}
              </Text>
            </View>
            {PRODUCT_PROFILE.features.remoteNode ? (
              <MostButton disabled={loading} onPress={onChangeNode}>
                {t('node.login.changeNode')}
              </MostButton>
            ) : null}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {t('node.login.accountTitle')}
          </Text>
          <View accessibilityLiveRegion="polite" style={styles.preview}>
            <View style={styles.avatar}>
              {avatarXml ? (
                <AvatarSvg xml={avatarXml} size={56} />
              ) : (
                <Image
                  accessibilityIgnoresInvertColors
                  source={DEFAULT_AVATAR}
                  style={styles.avatarImage}
                />
              )}
            </View>
            <View style={styles.previewText}>
              <Text style={styles.statusLabel}>
                {t('node.login.previewLabel')}
              </Text>
              <Text selectable style={styles.previewAddress}>
                {previewAddress ? shortAddress(previewAddress) : 'Most People'}
              </Text>
              <Text style={styles.hint}>
                {t(
                  previewAddress
                    ? 'node.login.previewHint'
                    : 'node.login.previewPending'
                )}
              </Text>
            </View>
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('node.account.username')}</Text>
            <MostTextInput
              accessibilityLabel={t('node.account.username')}
              autoCapitalize="none"
              autoComplete="username"
              autoCorrect={false}
              autoFocus
              editable={!loading}
              onChangeText={value => {
                setUsername(value)
                resetPreview()
              }}
              onSubmitEditing={submit}
              value={username}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('node.account.password')}</Text>
            <View style={styles.passwordRow}>
              <MostTextInput
                accessibilityLabel={t('node.account.password')}
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                editable={!loading}
                onChangeText={value => {
                  setPassword(value)
                  resetPreview()
                }}
                onSubmitEditing={submit}
                secureTextEntry={!showPassword}
                style={styles.passwordInput}
                value={password}
              />
              <Pressable
                accessibilityLabel={t(
                  showPassword
                    ? 'node.login.hidePassword'
                    : 'node.login.showPassword'
                )}
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setShowPassword(value => !value)}
                style={styles.passwordToggle}
              >
                {showPassword ? (
                  <EyeOff size={18} color={theme.colors.textSecondary} />
                ) : (
                  <Eye size={18} color={theme.colors.textSecondary} />
                )}
              </Pressable>
            </View>
            <Text
              style={
                isPasswordShort(password) ? styles.warningHint : styles.hint
              }
            >
              {t(
                isPasswordShort(password)
                  ? 'node.account.passwordShort'
                  : 'node.login.passwordHint'
              )}
            </Text>
          </View>

          {previewAddress && guestItems ? (
            <Text accessibilityRole="alert" style={styles.warningHint}>
              {guestItems.groups === undefined || !PRODUCT_PROFILE.features.chat
                ? t('guest.mergeUnknown')
                : t('guest.merge', {
                    groups: guestItems.groups,
                    files: guestItems.files,
                  })}
            </Text>
          ) : null}
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}

          <MostButton
            disabled={loading || !username.trim() || !password}
            icon={
              loading ? (
                <ActivityIndicator color={theme.colors.onAccent} />
              ) : previewAddress ? (
                <LogIn size={16} color={theme.colors.onAccent} />
              ) : (
                <ArrowRight size={16} color={theme.colors.onAccent} />
              )
            }
            onPress={submit}
            variant="primary"
          >
            {t(
              loading && previewAddress
                ? 'node.account.signingIn'
                : previewAddress
                  ? 'node.account.signIn'
                  : 'node.login.next'
            )}
          </MostButton>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  return StyleSheet.create({
    fill: { flex: 1 },
    content: {
      alignSelf: 'center',
      gap: 16,
      maxWidth: 640,
      padding: 20,
      paddingBottom: 40,
      width: '100%',
    },
    hero: { gap: 8 },
    heroTitle: {
      color: colors.text,
      fontSize: 28,
      fontWeight: '700',
      paddingTop: 12,
    },
    heroDesc: { color: colors.textSecondary, fontSize: 15, lineHeight: 22 },
    card: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      borderRadius: radii.large,
      gap: 14,
      padding: 18,
    },
    statusRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    statusDot: {
      backgroundColor: colors.success,
      borderRadius: 5,
      height: 10,
      width: 10,
    },
    statusText: { flex: 1, gap: 2 },
    statusLabel: { color: colors.textSecondary, fontSize: 13 },
    statusHost: { color: colors.text, fontSize: 18, fontWeight: '700' },
    sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    field: { gap: 6 },
    fieldLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
    hint: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    warningHint: { color: colors.warning, fontSize: 13, lineHeight: 19 },
    passwordRow: { justifyContent: 'center' },
    passwordInput: { paddingRight: 48 },
    passwordToggle: { padding: 4, position: 'absolute', right: 14 },
    preview: {
      alignItems: 'center',
      backgroundColor: colors.surfaceMuted,
      borderRadius: radii.medium,
      flexDirection: 'row',
      gap: 14,
      padding: 14,
    },
    avatar: {
      borderRadius: radii.medium,
      height: 56,
      overflow: 'hidden',
      width: 56,
    },
    avatarImage: { height: 56, width: 56 },
    previewText: { flex: 1, gap: 2 },
    previewAddress: { color: colors.text, fontSize: 16, fontWeight: '700' },
    error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  })
}
