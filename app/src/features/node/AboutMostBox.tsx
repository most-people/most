import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { ModalSafeAreaView } from '../../ui/AppSafeAreaProvider'
import { ArrowLeft } from 'lucide-react-native'
import appConfig from '../../../app.json'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import { useI18n } from '../../i18n'
import { IconButton, MostButton } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import { FeedbackModalHost } from '../../ui/feedback'

type AboutMostBoxProps = {
  visible: boolean
  onClose: () => void
  onOpenPrivacy: () => void
  onOpenTerms: () => void
  onOpenSupport: () => void
  onOpenAccountDeletion: () => void
  onSendFeedback: () => void
  onSaveSource: () => void
}

export function AboutMostBox({
  visible,
  onClose,
  onOpenPrivacy,
  onOpenTerms,
  onOpenSupport,
  onOpenAccountDeletion,
  onSendFeedback,
  onSaveSource,
}: AboutMostBoxProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme.colors)
  const open = (action: () => void) => {
    onClose()
    action()
  }
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeAreaView style={styles.page}>
        <View style={styles.header}>
          <IconButton
            accessibilityLabel={t('common.close')}
            variant="ghost"
            onPress={onClose}
          >
            <ArrowLeft size={22} color={theme.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>
            {t('me.about', { name: PRODUCT_PROFILE.displayName })}
          </Text>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.name}>{PRODUCT_PROFILE.displayName}</Text>
          <Text style={styles.version}>
            {t('me.aboutVersion', { version: appConfig.expo.version })}
          </Text>
          <Text style={styles.description}>
            {t(
              PRODUCT_PROFILE.features.chat ? 'me.aboutChat' : 'me.aboutFiles'
            )}
          </Text>
          {/* The filing covers the native app only, not the web build. */}
          {PRODUCT_PROFILE.appFilingNumber && Platform.OS !== 'web' ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                void Linking.openURL('https://beian.miit.gov.cn/').catch(
                  () => {}
                )
              }}
            >
              <Text style={styles.filing}>
                {t('me.aboutFiling', {
                  number: PRODUCT_PROFILE.appFilingNumber,
                })}
              </Text>
            </Pressable>
          ) : null}
          <Text style={styles.boundary}>{t('me.aboutAvailability')}</Text>
          {Platform.OS !== 'web' ? (
            <Text style={styles.boundary}>{t('me.aboutMobileBackground')}</Text>
          ) : null}
          {PRODUCT_PROFILE.features.chat ? (
            <Text style={styles.boundary}>{t('me.aboutChatBoundary')}</Text>
          ) : null}
          <View style={styles.actions}>
            <MostButton onPress={() => open(onSendFeedback)}>
              {t('node.about.feedback')}
            </MostButton>
            <MostButton variant="ghost" onPress={() => open(onOpenPrivacy)}>
              {t('node.about.privacy')}
            </MostButton>
            <MostButton variant="ghost" onPress={() => open(onOpenTerms)}>
              {t('node.about.terms')}
            </MostButton>
            <MostButton variant="ghost" onPress={() => open(onOpenSupport)}>
              {t('node.about.support')}
            </MostButton>
            {PRODUCT_PROFILE.features.sourceCode ? (
              <MostButton variant="ghost" onPress={() => open(onSaveSource)}>
                {t('node.about.source')}
              </MostButton>
            ) : null}
            {/* App stores require a way to delete the account in the app. */}
            <MostButton
              variant="ghost"
              onPress={() => open(onOpenAccountDeletion)}
            >
              {t('node.account.deleteAccount')}
            </MostButton>
          </View>
        </ScrollView>
      </ModalSafeAreaView>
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
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
    content: { padding: 24, gap: 18 },
    name: {
      color: colors.text,
      fontSize: 30,
      fontWeight: '700',
      marginTop: 30,
    },
    version: { color: colors.textSecondary, fontSize: 14 },
    description: { color: colors.text, fontSize: 18, lineHeight: 27 },
    filing: {
      color: colors.accent,
      fontSize: 13,
      lineHeight: 20,
      textDecorationLine: 'underline',
    },
    boundary: { color: colors.textSecondary, fontSize: 14, lineHeight: 22 },
    actions: { gap: 12, marginTop: 12 },
  })
}
