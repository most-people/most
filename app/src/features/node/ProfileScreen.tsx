import { useMemo, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ArrowLeft, LogOut } from 'lucide-react-native'
import { Avatar, Style } from '@dicebear/core'
import planetsDefinition from '@dicebear/styles/planets.json'
import * as Clipboard from 'expo-clipboard'
import { useI18n } from '../../i18n'
import { AvatarSvg } from '../../ui/AvatarSvg'
import { IconButton, MostButton } from '../../ui/components'
import { getFriendlyRemoteConnectionError } from '../../ui/presentation'
import { useMostBoxTheme } from '../../ui/theme'
import type { MostBoxMobileClient } from '../../mobileCore/types'
import { DeviceCertTtlSection } from './DeviceCertTtlSection'
import { AccountSyncRow } from './AccountSyncRow'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import { FeedbackModalHost, useFeedback } from '../../ui/feedback'

type ProfileScreenProps = {
  visible: boolean
  onClose: () => void
  onOpenAccountDeletion: () => void | Promise<void>
  username?: string
  address: string
  client?: MostBoxMobileClient | null
  /** Device certificate of the signed-in identity; empty when signed out. */
  deviceCert?: string
}

export function ProfileScreen({
  visible,
  onClose,
  onOpenAccountDeletion,
  username,
  address,
  client,
  deviceCert,
}: ProfileScreenProps) {
  const { locale, t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme.colors)
  const { alert, toast } = useFeedback()
  const [signingOut, setSigningOut] = useState(false)
  const signedIn = Boolean(client && deviceCert)

  const signOut = async () => {
    if (!client || signingOut) return
    setSigningOut(true)
    try {
      await client.signOut()
      onClose()
    } catch (error) {
      toast(getFriendlyRemoteConnectionError(error, locale), 'error')
    } finally {
      setSigningOut(false)
    }
  }

  const confirmSignOut = () => {
    alert(
      t('node.account.signOutConfirmTitle'),
      t('node.account.signOutConfirmBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('node.account.signOut'),
          style: 'destructive',
          onPress: () => void signOut(),
        },
      ]
    )
  }
  const xml = useMemo(
    () =>
      new Avatar(new Style(planetsDefinition), {
        seed: 'most.box@' + address,
      }).toString(),
    [address]
  )

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.page}>
        <View style={styles.header}>
          <IconButton
            accessibilityLabel={t('common.back')}
            variant="ghost"
            onPress={onClose}
          >
            <ArrowLeft size={22} color={theme.colors.text} />
          </IconButton>
          <Text style={styles.title}>{t('me.profile')}</Text>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <View style={styles.avatar}>
              <AvatarSvg xml={xml} size={80} />
            </View>
            <Text style={styles.label}>{t('node.account.username')}</Text>
            <Text selectable style={styles.value}>
              {username ||
                t('me.defaultName', { name: PRODUCT_PROFILE.displayName })}
            </Text>
            <Text style={styles.label}>{t('me.address')}</Text>
            <Text selectable style={styles.address}>
              {address || t('me.localIdentity')}
            </Text>
            <MostButton
              disabled={!address}
              onPress={() => Clipboard.setStringAsync(address)}
            >
              {t('common.copy')}
            </MostButton>
          </View>
          {client && deviceCert ? (
            <View style={styles.card}>
              <DeviceCertTtlSection client={client} cert={deviceCert} />
            </View>
          ) : null}
          {client && deviceCert && address ? (
            <View style={styles.card}>
              <AccountSyncRow client={client} refreshKey={address} />
            </View>
          ) : null}
          {PRODUCT_PROFILE.features.remoteNode || signedIn ? (
            <View style={styles.card}>
              {signedIn ? (
                <MostButton
                  disabled={signingOut}
                  icon={<LogOut size={16} color={theme.colors.danger} />}
                  labelStyle={styles.danger}
                  onPress={confirmSignOut}
                >
                  {t(
                    signingOut
                      ? 'node.account.signingOut'
                      : 'node.account.signOut'
                  )}
                </MostButton>
              ) : null}
              {PRODUCT_PROFILE.features.remoteNode ? (
                <MostButton onPress={onOpenAccountDeletion}>
                  {t('node.account.deleteAccount')}
                </MostButton>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
      <FeedbackModalHost />
    </Modal>
  )
}

function createStyles(colors: ReturnType<typeof useMostBoxTheme>['colors']) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
    },
    title: { color: colors.text, fontSize: 18, fontWeight: '700' },
    content: { padding: 16, gap: 16 },
    card: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      backgroundColor: colors.surface,
      borderRadius: 12,
      padding: 20,
      gap: 12,
    },
    avatar: {
      width: 80,
      height: 80,
      borderRadius: 12,
      overflow: 'hidden',
      marginBottom: 12,
    },
    label: { color: colors.textSecondary, fontSize: 14 },
    value: { color: colors.text, fontSize: 20, fontWeight: '600' },
    address: { color: colors.text, fontSize: 14, flexShrink: 1 },
    danger: { color: colors.danger },
  })
}
