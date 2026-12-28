import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useI18n } from '../i18n'
import { REPORT_EMAIL } from '../privacy/legalUrls'
import { BottomSheetCard, MostButton } from '../ui/components'
import { FeedbackModalHost } from '../ui/feedback'
import { useMostBoxTheme } from '../ui/theme'
import { useMailText, type MailText } from './useMailText'

/** A report as it will be sent, with the two ways to send it. */
export function MailTextReview({ text }: { text: MailText }) {
  const { t } = useI18n()
  const { copy, openMail } = useMailText()
  const styles = createStyles(useMostBoxTheme().colors)

  return (
    <>
      <Text style={styles.hint}>
        {t('report.review.hint', { email: REPORT_EMAIL })}
      </Text>
      <ScrollView nestedScrollEnabled style={styles.preview}>
        <Text selectable style={styles.previewText}>
          {text.body}
        </Text>
      </ScrollView>
      <MostButton variant="primary" onPress={() => void copy(text)}>
        {t('report.copy')}
      </MostButton>
      <MostButton onPress={() => void openMail(text)}>
        {t('report.openMail')}
      </MostButton>
    </>
  )
}

export function MailTextSheet({
  title,
  text,
  onClose,
}: {
  title: string
  text: MailText
  onClose: () => void
}) {
  const { t } = useI18n()
  const styles = createStyles(useMostBoxTheme().colors)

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
            {title}
          </Text>
          <MailTextReview text={text} />
          <MostButton variant="ghost" onPress={onClose}>
            {t('common.close')}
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
    card: { gap: 14 },
    title: { color: colors.text, fontSize: 20, fontWeight: '700' },
    hint: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
    preview: {
      maxHeight: 180,
      padding: 12,
      borderRadius: 8,
      backgroundColor: colors.surfaceSubtle,
    },
    previewText: { color: colors.text, fontSize: 13, lineHeight: 19 },
  })
}
