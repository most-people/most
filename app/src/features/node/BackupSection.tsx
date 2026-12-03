import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'
import * as Sharing from 'expo-sharing'
import { useI18n } from '../../i18n'
import {
  pickBackupDirectorySource,
  pickBackupDirectoryTarget,
} from '../../backup/backupDirectoryStorage'
import { formatAttachmentSize } from '../chat/attachmentModel'
import { MostButton, MostTextInput } from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import type { MostBoxMobileClient } from '../../mobileCore/types'

type BackupSectionProps = {
  client: MostBoxMobileClient
  address: string
}

type BackupAction =
  'export' | 'import' | 'exportFolder' | 'importFolder' | 'snapshot' | null

type SnapshotInfo = Awaited<
  ReturnType<NonNullable<MostBoxMobileClient['getBackupSnapshot']>>
>

/**
 * Encrypted backup of channels and chat history (docs/data-custody-design.md).
 * The file uses the web client's format, so either can restore it; restoring
 * needs the same username and password.
 */
export function BackupSection({ client, address }: BackupSectionProps) {
  const { t, formatDateTime } = useI18n()
  const theme = useMostBoxTheme()
  const [password, setPassword] = useState('')
  const [snapshot, setSnapshot] = useState<SnapshotInfo>(null)

  useEffect(() => {
    let cancelled = false
    void client.getBackupSnapshot?.().then(info => {
      if (!cancelled) setSnapshot(info)
    })
    return () => {
      cancelled = true
    }
  }, [client])
  const [action, setAction] = useState<BackupAction>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const errorText = (nextError: unknown) => {
    const code = (nextError as { code?: string })?.code
    if (code === 'WRONG_PASSWORD') return t('node.backup.wrongPassword')
    if (code === 'BACKUP_DECRYPT_FAILED') return t('node.backup.decryptFailed')
    return nextError instanceof Error && nextError.message
      ? nextError.message
      : t('node.backup.failed')
  }

  const exportBackup = async () => {
    if (!client.exportEncryptedBackup) throw new Error(t('node.backup.failed'))
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error(t('node.backup.shareUnavailable'))
    }
    const { content, summary } = await client.exportEncryptedBackup(password)
    const date = new Date().toISOString().slice(0, 10)
    const fileName = `${address.slice(-4)}-most-account-${date}.txt`
    const fileUri = `${FileSystem.cacheDirectory}${fileName}`
    await FileSystem.writeAsStringAsync(fileUri, content)
    setPassword('')
    setMessage(
      t('node.backup.exported', {
        channels: summary.channels,
        entries: summary.entries,
        files: summary.files,
      })
    )
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/plain',
      dialogTitle: t('node.backup.export'),
    })
  }

  const importBackup = async () => {
    if (!client.importEncryptedBackup) throw new Error(t('node.backup.failed'))
    const picked = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type: '*/*',
    })
    if (picked.canceled) return
    const content = await FileSystem.readAsStringAsync(picked.assets[0].uri)
    const result = await client.importEncryptedBackup(password, content)
    setPassword('')
    setMessage(
      t('node.backup.imported', {
        verified: result.entriesVerified,
        rejected: result.entriesRejected,
        unrestored: result.entriesUnrestored,
      })
    )
  }

  const exportFolder = async () => {
    if (!client.exportBackupDirectory) throw new Error(t('node.backup.failed'))
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const target = await pickBackupDirectoryTarget(
      `${address.slice(-4)}-most-account-${stamp}`
    )
    if (!target) return
    const { summary, files } = await client.exportBackupDirectory(
      password,
      target
    )
    setPassword('')
    setMessage(
      t('node.backup.exportedFolder', {
        channels: summary.channels,
        entries: summary.entries,
        included: files.included,
        size: formatAttachmentSize(files.bytes),
        skipped: files.skipped,
      })
    )
  }

  const importFolder = async () => {
    if (!client.importBackupDirectory) throw new Error(t('node.backup.failed'))
    const picked = await pickBackupDirectorySource()
    if (!picked) return
    try {
      const { result, files } = await client.importBackupDirectory(
        password,
        picked.source
      )
      setPassword('')
      setMessage(
        [
          t('node.backup.imported', {
            verified: result.entriesVerified,
            rejected: result.entriesRejected,
            unrestored: result.entriesUnrestored,
          }),
          t('node.backup.importedFiles', { ...files }),
        ].join('\n')
      )
    } finally {
      picked.cleanup()
    }
  }

  const restoreSnapshot = async () => {
    if (!client.restoreBackupSnapshot) throw new Error(t('node.backup.failed'))
    const result = await client.restoreBackupSnapshot()
    setMessage(
      t('node.backup.imported', {
        verified: result.entriesVerified,
        rejected: result.entriesRejected,
        unrestored: result.entriesUnrestored,
      })
    )
  }

  const run = async (next: Exclude<BackupAction, null>) => {
    if (action || (next !== 'snapshot' && !password)) return
    setAction(next)
    setMessage('')
    setError('')
    try {
      if (next === 'export') await exportBackup()
      else if (next === 'import') await importBackup()
      else if (next === 'exportFolder') await exportFolder()
      else if (next === 'importFolder') await importFolder()
      else await restoreSnapshot()
    } catch (nextError) {
      setError(errorText(nextError))
    } finally {
      setAction(null)
    }
  }

  const busyIcon = (target: BackupAction) =>
    action === target ? (
      <ActivityIndicator color={theme.colors.onAccent} />
    ) : undefined

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: theme.colors.text }]}>
        {t('node.backup.title')}
      </Text>
      <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
        {t('node.backup.desc')}
      </Text>
      <MostTextInput
        autoCapitalize="none"
        autoCorrect={false}
        editable={!action}
        onChangeText={setPassword}
        placeholder={t('node.account.password')}
        secureTextEntry
        value={password}
      />
      <MostButton
        disabled={Boolean(action) || !password}
        icon={busyIcon('export')}
        onPress={() => void run('export')}
      >
        {t('node.backup.export')}
      </MostButton>
      <MostButton
        disabled={Boolean(action) || !password}
        icon={busyIcon('import')}
        onPress={() => void run('import')}
      >
        {t('node.backup.import')}
      </MostButton>
      <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
        {t('node.backup.folderNote')}
      </Text>
      <MostButton
        disabled={Boolean(action) || !password}
        icon={busyIcon('exportFolder')}
        onPress={() => void run('exportFolder')}
      >
        {t('node.backup.exportFolder')}
      </MostButton>
      <MostButton
        disabled={Boolean(action) || !password}
        icon={busyIcon('importFolder')}
        onPress={() => void run('importFolder')}
      >
        {t('node.backup.importFolder')}
      </MostButton>
      {snapshot ? (
        <>
          <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
            {t('node.backup.snapshotInfo', {
              time: formatDateTime(snapshot.savedAt),
              node: snapshot.nodeUrl,
              channels: snapshot.summary.channels,
              entries: snapshot.summary.entries,
            })}
          </Text>
          <MostButton
            disabled={Boolean(action)}
            icon={busyIcon('snapshot')}
            onPress={() => void run('snapshot')}
          >
            {t('node.backup.restoreSnapshot')}
          </MostButton>
        </>
      ) : null}
      {message ? (
        <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
          {message}
        </Text>
      ) : null}
      {error ? (
        <Text style={[styles.note, { color: theme.colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 18 },
})
