import { useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Eye, EyeOff, UserRound } from 'lucide-react-native'
import type { MostBoxMobileClient } from '../../mobileCore/types'
import { useI18n } from '../../i18n'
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

type LoginScreenProps = {
  client: MostBoxMobileClient
  /** Host of the connected node, shown with a way to change it. */
  nodeHost: string
  onChangeNode: () => void
}

function shortAddress(value: string) {
  if (value.length <= 18) return value
  return `${value.slice(0, 10)}...${value.slice(-6)}`
}

/**
 * Two-step sign-in, mirroring the web /login/ page: preview the avatar and
 * address the credentials derive, then confirm to sign in.
 */
export function LoginScreen({
  client,
  nodeHost,
  onChangeNode,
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
  const requestRef = useRef(0)
  const avatarXml = useMemo(
    () => (previewAddress ? accountAvatarXml(previewAddress) : null),
    [previewAddress]
  )

  const resetPreview = () => {
    requestRef.current += 1
    setPreviewAddress('')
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
      const address = await client.previewAddress({ username, password })
      if (request === requestRef.current) setPreviewAddress(address)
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
      // Signed in: the app leaves this page on its own.
      await client.signIn({ username, password })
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
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.fill}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('node.account.signIn')}
          </Text>
          <View style={styles.nodeRow}>
            <Text numberOfLines={1} style={styles.nodeText}>
              {t('node.login.connectedTo', { host: nodeHost })}
            </Text>
            <Pressable
              accessibilityRole="link"
              disabled={loading}
              hitSlop={8}
              onPress={onChangeNode}
            >
              <Text style={styles.nodeLink}>{t('node.login.changeNode')}</Text>
            </Pressable>
          </View>
          <View style={styles.avatar}>
            {avatarXml ? (
              <AvatarSvg xml={avatarXml} size={72} />
            ) : (
              <UserRound size={36} color={theme.colors.textSecondary} />
            )}
          </View>
          <Text style={styles.addressLabel}>
            {previewAddress ? shortAddress(previewAddress) : 'Most People'}
          </Text>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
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
            placeholder={t('node.account.username')}
            value={username}
          />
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
              placeholder={t('node.account.password')}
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
          {isPasswordShort(password) ? (
            <Text style={styles.hint}>{t('node.account.passwordShort')}</Text>
          ) : null}
          {previewAddress ? (
            <View style={styles.buttonRow}>
              <MostButton disabled style={styles.rowButton}>
                {t('node.login.checkAddress')}
              </MostButton>
              <MostButton
                disabled={loading}
                icon={
                  loading ? (
                    <ActivityIndicator color={theme.colors.onAccent} />
                  ) : undefined
                }
                onPress={submit}
                style={styles.rowButton}
                variant="primary"
              >
                {t(loading ? 'node.account.signingIn' : 'node.login.confirm')}
              </MostButton>
            </View>
          ) : (
            <MostButton
              disabled={loading}
              icon={
                loading ? (
                  <ActivityIndicator color={theme.colors.accent} />
                ) : undefined
              }
              onPress={submit}
            >
              {t('node.login.next')}
            </MostButton>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  return StyleSheet.create({
    fill: { flex: 1 },
    scroll: { flexGrow: 1, padding: 20, paddingTop: 32 },
    nodeRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
    },
    nodeText: { color: colors.textSecondary, flexShrink: 1, fontSize: 13 },
    nodeLink: { color: colors.accent, fontSize: 13, fontWeight: '600' },
    card: {
      ...getGlassSurfaceStyle(theme, 'elevated'),
      alignSelf: 'center',
      width: '100%',
      maxWidth: 420,
      gap: 12,
      padding: 24,
      borderRadius: radii.xlarge,
    },
    title: {
      color: colors.text,
      fontSize: 26,
      fontWeight: '700',
      textAlign: 'center',
    },
    avatar: {
      alignSelf: 'center',
      alignItems: 'center',
      justifyContent: 'center',
      width: 72,
      height: 72,
      marginTop: 8,
      overflow: 'hidden',
      borderRadius: radii.large,
      backgroundColor: colors.surfaceMuted,
    },
    addressLabel: {
      color: colors.textSecondary,
      fontSize: 15,
      textAlign: 'center',
      marginBottom: 4,
    },
    error: { color: colors.danger, fontSize: 14, textAlign: 'center' },
    passwordRow: { justifyContent: 'center' },
    passwordInput: { paddingRight: 48 },
    passwordToggle: {
      position: 'absolute',
      right: 14,
      padding: 4,
    },
    hint: { color: colors.warning, fontSize: 13, lineHeight: 19 },
    buttonRow: { flexDirection: 'row', gap: 10 },
    rowButton: { flex: 1 },
  })
}
