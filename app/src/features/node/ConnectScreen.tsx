import { useMemo, useState } from 'react'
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
import {
  ArrowRight,
  Download,
  History,
  Server,
  UserRound,
} from 'lucide-react-native'
import { useI18n, type MessageKey } from '../../i18n'
import type {
  MobileCoreSnapshot,
  MostBoxMobileClient,
} from '../../mobileCore/types'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import {
  MostButton,
  MostTextInput,
  getGlassSurfaceStyle,
} from '../../ui/components'
import { getFriendlyRemoteConnectionError } from '../../ui/presentation'
import { type MostBoxTheme, useMostBoxTheme } from '../../ui/theme'
import { NodeMetrics } from './NodeMetrics'

type ConnectScreenProps = {
  client: MostBoxMobileClient
  snapshot: MobileCoreSnapshot
  /** Shown on its own before sign-in: adds the page title. */
  standalone?: boolean
  onConnected?: () => void
  /** Shown while connected but signed out: goes on to sign in. */
  onContinue?: () => void
  onOpenUrl: (url: string) => void
}

// Nodes are always MostBox, whichever product this build is.
const DOWNLOAD_URL = 'https://most.box/download/'

export function formatNodeHost(value: string) {
  try {
    return new URL(value).host
  } catch {
    return value
  }
}

function normalizeNodeUrl(value: string) {
  return value.trim().replace(/\/+$/, '')
}

/**
 * Web: picks the node to use, mirroring the desktop web /connect/ page.
 * Signing in is a separate page (/login/) once a node is connected.
 */
export function ConnectScreen({
  client,
  snapshot,
  standalone = false,
  onConnected,
  onContinue,
  onOpenUrl,
}: ConnectScreenProps) {
  const { locale, t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [urlInput, setUrlInput] = useState('')
  const [inviteInput, setInviteInput] = useState('')
  const [connectingUrl, setConnectingUrl] = useState('')
  const [error, setError] = useState('')

  const node = snapshot.node
  const connected = node.status === 'ready'
  const connectedUrl = connected ? normalizeNodeUrl(node.endpoint || '') : ''
  const recentNodes = client
    .getNodeHistory()
    .filter(item => !item.local && normalizeNodeUrl(item.url) !== connectedUrl)
  const statusError =
    !connected && node.error
      ? getFriendlyRemoteConnectionError(node.error, locale)
      : ''

  const connect = async (url: string, invite: string) => {
    if (connectingUrl) return
    const nextUrl = normalizeNodeUrl(url)
    if (!nextUrl) return
    setConnectingUrl(nextUrl)
    setError('')
    try {
      await client.connectRemote({ url: nextUrl, invite: invite.trim() })
      setUrlInput('')
      setInviteInput('')
      onConnected?.()
    } catch (nextError) {
      setUrlInput(nextUrl)
      setInviteInput(invite)
      setError(getFriendlyRemoteConnectionError(nextError, locale))
    } finally {
      setConnectingUrl('')
    }
  }

  const guide: Array<{
    Icon: typeof Server
    title: MessageKey
    desc: MessageKey
    action?: { label: MessageKey; url: string }
  }> = [
    {
      Icon: UserRound,
      title: 'connect.guide.friendTitle',
      desc: 'connect.guide.friendDesc',
    },
    {
      Icon: Download,
      title: 'connect.guide.clientTitle',
      desc: 'connect.guide.clientDesc',
      action: { label: 'connect.guide.clientAction', url: DOWNLOAD_URL },
    },
    {
      Icon: Server,
      title: 'connect.guide.selfHostTitle',
      desc: 'connect.guide.selfHostDesc',
      action: {
        label: 'connect.guide.selfHostAction',
        url: `${DOWNLOAD_URL}#node-deployments`,
      },
    },
  ]

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.fill}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {standalone ? (
          <View style={styles.hero}>
            <Text accessibilityRole="header" style={styles.heroTitle}>
              {t('connect.title')}
            </Text>
            <Text style={styles.heroDesc}>
              {t(
                PRODUCT_PROFILE.features.chat
                  ? 'connect.desc'
                  : 'connect.descFiles'
              )}
            </Text>
          </View>
        ) : null}

        <View accessibilityLiveRegion="polite" style={styles.card}>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                connected ? styles.statusDotOn : styles.statusDotOff,
              ]}
            />
            {connected ? (
              <View style={styles.statusText}>
                <Text style={styles.statusLabel}>
                  {t('connect.status.connected')}
                </Text>
                <Text numberOfLines={1} style={styles.statusHost}>
                  {formatNodeHost(connectedUrl)}
                </Text>
              </View>
            ) : null}
            {connected && onContinue ? (
              <MostButton
                icon={<ArrowRight size={16} color={theme.colors.onAccent} />}
                onPress={onContinue}
                variant="primary"
              >
                {t('connect.status.continue')}
              </MostButton>
            ) : null}
            {connected ? null : (
              <Text style={styles.statusHost}>
                {t('connect.status.disconnected')}
              </Text>
            )}
          </View>
          {statusError ? <Text style={styles.error}>{statusError}</Text> : null}
          {connected && node.authenticated ? (
            <NodeMetrics snapshot={snapshot} />
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {t(connected ? 'connect.form.switchTitle' : 'connect.form.title')}
          </Text>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('connect.form.urlLabel')}</Text>
            <MostTextInput
              accessibilityLabel={t('connect.form.urlLabel')}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!connectingUrl}
              inputMode="url"
              onChangeText={setUrlInput}
              onSubmitEditing={() => void connect(urlInput, inviteInput)}
              placeholder="node.example.com"
              value={urlInput}
            />
            <Text style={styles.fieldHint}>{t('connect.form.urlHint')}</Text>
          </View>
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>
              {t('connect.form.inviteLabel')}
            </Text>
            <MostTextInput
              accessibilityLabel={t('connect.form.inviteLabel')}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!connectingUrl}
              onChangeText={setInviteInput}
              onSubmitEditing={() => void connect(urlInput, inviteInput)}
              secureTextEntry
              value={inviteInput}
            />
            <Text style={styles.fieldHint}>{t('connect.form.inviteHint')}</Text>
          </View>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          <MostButton
            disabled={Boolean(connectingUrl) || !urlInput.trim()}
            icon={
              connectingUrl && connectingUrl === normalizeNodeUrl(urlInput) ? (
                <ActivityIndicator color={theme.colors.onAccent} />
              ) : (
                <Server size={16} color={theme.colors.onAccent} />
              )
            }
            onPress={() => void connect(urlInput, inviteInput)}
            variant="primary"
          >
            {t(
              connectingUrl && connectingUrl === normalizeNodeUrl(urlInput)
                ? 'node.connection.connecting'
                : 'connect.form.submit'
            )}
          </MostButton>
        </View>

        {recentNodes.length ? (
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <History size={14} color={theme.colors.textSecondary} />
              <Text style={styles.sectionTitleMuted}>
                {t('connect.recent.title')}
              </Text>
            </View>
            {recentNodes.map(item => {
              const url = normalizeNodeUrl(item.url)
              return (
                <View key={item.url} style={styles.recentRow}>
                  <Text numberOfLines={1} style={styles.recentHost}>
                    {formatNodeHost(item.url)}
                  </Text>
                  <MostButton
                    disabled={Boolean(connectingUrl)}
                    icon={
                      connectingUrl === url ? (
                        <ActivityIndicator color={theme.colors.accent} />
                      ) : undefined
                    }
                    onPress={() => void connect(item.url, item.invite)}
                    style={styles.recentButton}
                  >
                    {t(
                      connectingUrl === url
                        ? 'node.connection.connecting'
                        : 'connect.form.submit'
                    )}
                  </MostButton>
                </View>
              )
            })}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('connect.guide.title')}</Text>
          <Text style={styles.fieldHint}>
            {t(
              PRODUCT_PROFILE.features.chat
                ? 'connect.guide.desc'
                : 'connect.guide.descFiles'
            )}
          </Text>
          {guide.map(({ Icon, title, desc, action }) => (
            <View key={title} style={styles.guideItem}>
              <Icon size={18} color={theme.colors.accent} />
              <View style={styles.guideText}>
                <Text style={styles.guideTitle}>{t(title)}</Text>
                <Text style={styles.guideDesc}>{t(desc)}</Text>
                {action ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => onOpenUrl(action.url)}
                    style={styles.guideLink}
                  >
                    <Text style={styles.guideLinkText}>{t(action.label)}</Text>
                    <ArrowRight size={14} color={theme.colors.accent} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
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
    hero: { gap: 8, paddingTop: 12 },
    heroTitle: { color: colors.text, fontSize: 28, fontWeight: '700' },
    heroDesc: { color: colors.textSecondary, fontSize: 15, lineHeight: 22 },
    card: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      borderRadius: radii.large,
      gap: 14,
      padding: 18,
    },
    statusRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    statusDot: { borderRadius: 5, height: 10, width: 10 },
    statusDotOn: { backgroundColor: colors.success },
    statusDotOff: { backgroundColor: colors.textMuted },
    statusText: { flex: 1, gap: 2 },
    statusLabel: { color: colors.textSecondary, fontSize: 13 },
    statusHost: { color: colors.text, fontSize: 18, fontWeight: '700' },
    section: { gap: 10 },
    sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    sectionTitleRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
    sectionTitleMuted: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '700',
    },
    field: { gap: 6 },
    fieldLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
    fieldHint: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
    recentRow: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      alignItems: 'center',
      borderRadius: radii.medium,
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    recentHost: {
      color: colors.text,
      flex: 1,
      fontSize: 15,
      fontWeight: '600',
    },
    recentButton: { minHeight: 36 },
    guideItem: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      borderRadius: radii.medium,
      flexDirection: 'row',
      gap: 12,
      padding: 16,
    },
    guideText: { flex: 1, gap: 4 },
    guideTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    guideDesc: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    guideLink: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexDirection: 'row',
      gap: 4,
      marginTop: 4,
    },
    guideLinkText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  })
}
