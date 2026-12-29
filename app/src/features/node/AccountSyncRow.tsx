import { useEffect, useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { useI18n } from '../../i18n'
import { PRODUCT_PROFILE } from '../../product/productProfile'
import { useMostBoxTheme, type MostBoxTheme } from '../../ui/theme'
import type {
  AccountSyncInfo,
  MostBoxMobileClient,
} from '../../mobileCore/types'

type AccountSyncRowProps = {
  client: MostBoxMobileClient
  /** 节点或账号变化时重新读取状态。 */
  refreshKey: string
}

/**
 * 登录即同步，没有开关；显示同步设备数，只有 1 台时提示风险。
 * 每台设备可选保存账号文件列表里的全部文件。
 */
export function AccountSyncRow({ client, refreshKey }: AccountSyncRowProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = createStyles(theme)
  const [info, setInfo] = useState<AccountSyncInfo | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    client
      .getAccountSync()
      .then(next => active && setInfo(next))
      .catch(() => active && setInfo(null))
    return () => {
      active = false
    }
  }, [client, refreshKey])

  if (!info?.available) return null

  const toggleKeepAll = async (enabled: boolean) => {
    setSaving(true)
    try {
      await client.setKeepAllFiles(enabled)
      setInfo(await client.getAccountSync())
    } catch {
      // 状态以节点为准：失败时重新读取，开关回到实际值。
      setInfo(await client.getAccountSync().catch(() => info))
    } finally {
      setSaving(false)
    }
  }

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t('node.sync.title')}</Text>
      <Text style={styles.note}>
        {t(
          PRODUCT_PROFILE.features.chat
            ? 'node.sync.desc'
            : 'node.sync.descFiles'
        )}
      </Text>
      {info.devices > 1 ? (
        <Text style={styles.note}>
          {t('node.sync.devices', { count: info.devices })}
        </Text>
      ) : info.devices === 1 ? (
        <Text style={styles.warning}>{t('node.sync.onlyDevice')}</Text>
      ) : null}
      <View style={styles.toggleRow}>
        <View style={styles.toggleText}>
          <Text style={styles.label}>{t('node.sync.keepAll')}</Text>
          <Text style={styles.note}>{t('node.sync.keepAllDesc')}</Text>
        </View>
        <Switch
          accessibilityLabel={t('node.sync.keepAll')}
          disabled={saving}
          onValueChange={value => void toggleKeepAll(value)}
          value={info.keepAllFiles}
        />
      </View>
      {info.keepAllFiles && info.missingFiles > 0 ? (
        <Text style={styles.note}>
          {t('node.sync.missingFiles', { count: info.missingFiles })}
        </Text>
      ) : null}
    </View>
  )
}

function createStyles(theme: MostBoxTheme) {
  const { colors } = theme
  return StyleSheet.create({
    section: { gap: 8 },
    title: { color: colors.text, fontSize: 13, fontWeight: '700' },
    label: { color: colors.text, fontSize: 13 },
    note: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
    warning: { color: colors.danger, fontSize: 12, lineHeight: 17 },
    toggleRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    toggleText: { flex: 1, gap: 2 },
  })
}
