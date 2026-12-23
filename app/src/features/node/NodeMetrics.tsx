import type { ReactNode } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Activity, HardDrive, ShieldCheck } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import type { MobileCoreSnapshot } from '../../mobileCore/types'
import { usesAccessibilityLayout } from '../../ui/presentation'
import { type MostBoxTheme, useMostBoxTheme } from '../../ui/theme'

type NodeMetricsProps = {
  snapshot: MobileCoreSnapshot
}

/** Online peers, held files and attachment verification for the node. */
export function NodeMetrics({ snapshot }: NodeMetricsProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme)
  const { fontScale } = useWindowDimensions()
  const isRemote = snapshot.node.mode === 'remote'
  return (
    <View
      style={[
        styles.metrics,
        usesAccessibilityLayout(fontScale) ? styles.metricsColumn : null,
      ]}
    >
      <Metric
        styles={styles}
        icon={<Activity size={17} color={theme.colors.accent} />}
        label={t('node.metric.onlinePeers')}
        value={String(snapshot.node.peerCount)}
      />
      <Metric
        styles={styles}
        icon={<HardDrive size={17} color={theme.colors.info} />}
        label={t(
          isRemote ? 'node.metric.remoteFiles' : 'node.metric.localSeeds'
        )}
        value={String(snapshot.holdings.length)}
      />
      <Metric
        styles={styles}
        icon={<ShieldCheck size={17} color={theme.colors.warning} />}
        label={t('node.metric.attachmentVerification')}
        value={t('node.metric.enabled')}
      />
    </View>
  )
}

function Metric({
  styles,
  icon,
  label,
  value,
}: {
  styles: ReturnType<typeof createStyles>
  icon: ReactNode
  label: string
  value: string
}) {
  return (
    <View style={styles.metric}>
      <View style={styles.metricIcon}>{icon}</View>
      <Text maxFontSizeMultiplier={2} style={styles.metricValue}>
        {value}
      </Text>
      <Text maxFontSizeMultiplier={2} style={styles.metricLabel}>
        {label}
      </Text>
    </View>
  )
}

function createStyles({ colors, radii }: MostBoxTheme) {
  return StyleSheet.create({
    metrics: { flexDirection: 'row', gap: 8 },
    metricsColumn: { flexDirection: 'column' },
    metric: {
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      flex: 1,
      gap: 4,
      justifyContent: 'center',
      minHeight: 108,
      minWidth: 0,
      paddingHorizontal: 10,
      paddingVertical: 14,
    },
    metricIcon: { height: 24, justifyContent: 'center', width: 24 },
    metricValue: { color: colors.text, fontSize: 24, fontWeight: '700' },
    metricLabel: {
      color: colors.textSecondary,
      fontSize: 10,
      fontWeight: '500',
    },
  })
}
