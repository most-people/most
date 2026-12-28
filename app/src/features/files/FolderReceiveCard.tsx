import { memo, useCallback, useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { Check, ListChecks, X } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import type { FolderFile } from '../../mobileCore/types'
import { BottomSheetCard, IconButton, MostButton } from '../../ui/components'
import {
  darkTheme,
  lightTheme,
  useMostBoxTheme,
  type MostBoxTheme,
} from '../../ui/theme'
import { formatAttachmentSize } from '../chat/attachmentModel'
import {
  getDefaultSelection,
  getSelectedFiles,
  getTotalSize,
  togglePath,
} from './folderSelection'

type FolderReceiveCardProps = {
  disabled: boolean
  files: FolderFile[]
  folderName: string
  onClose: () => void
  onConfirm: (files: FolderFile[]) => void
}

export function FolderReceiveCard({
  disabled,
  files,
  folderName,
  onClose,
  onConfirm,
}: FolderReceiveCardProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = cardStyles[theme.mode]
  const [selected, setSelected] = useState<ReadonlySet<string>>(() =>
    getDefaultSelection(files)
  )
  const chosen = useMemo(
    () => getSelectedFiles(files, selected),
    [files, selected]
  )
  const handleToggle = useCallback((path: string) => {
    setSelected(current => togglePath(current, path))
  }, [])

  return (
    <BottomSheetCard style={styles.card}>
      <View style={styles.header}>
        <ListChecks size={20} color={theme.colors.accent} />
        <Text
          maxFontSizeMultiplier={1.5}
          numberOfLines={2}
          style={styles.title}
        >
          {folderName}
        </Text>
        <IconButton
          accessibilityLabel={t('common.close')}
          hitSlop={8}
          onPress={onClose}
          variant="ghost"
        >
          <X size={20} color={theme.colors.textSecondary} />
        </IconButton>
      </View>

      <Text
        accessibilityLiveRegion="polite"
        maxFontSizeMultiplier={1.6}
        style={styles.summary}
      >
        {t('app.folder.selected', {
          count: chosen.length,
          total: files.length,
          size: formatAttachmentSize(getTotalSize(chosen)),
        })}
      </Text>
      <View style={styles.actions}>
        <MostButton
          disabled={chosen.length === files.length}
          onPress={() => setSelected(new Set(files.map(file => file.path)))}
          style={styles.action}
        >
          {t('app.folder.selectAll')}
        </MostButton>
        <MostButton
          disabled={chosen.length === 0}
          onPress={() => setSelected(new Set())}
          style={styles.action}
        >
          {t('app.folder.selectNone')}
        </MostButton>
      </View>

      <FlatList
        data={files}
        extraData={selected}
        keyExtractor={file => file.path}
        ListEmptyComponent={
          <Text maxFontSizeMultiplier={1.6} style={styles.summary}>
            {t('app.folder.empty')}
          </Text>
        }
        renderItem={({ item }) => (
          <FolderFileRow
            checked={selected.has(item.path)}
            file={item}
            onToggle={handleToggle}
          />
        )}
        style={styles.list}
      />

      <Text maxFontSizeMultiplier={1.6} style={styles.summary}>
        {t('app.receive.trustHint')}
      </Text>
      <View style={styles.actions}>
        <MostButton onPress={onClose} style={styles.action} variant="ghost">
          {t('common.cancel')}
        </MostButton>
        <MostButton
          disabled={disabled || chosen.length === 0}
          onPress={() => onConfirm(chosen)}
          style={styles.action}
          variant="primary"
        >
          {t('app.receive.confirmDownload')}
        </MostButton>
      </View>
    </BottomSheetCard>
  )
}

type FolderFileRowProps = {
  checked: boolean
  file: FolderFile
  onToggle: (path: string) => void
}

const FolderFileRow = memo(function FolderFileRow({
  checked,
  file,
  onToggle,
}: FolderFileRowProps) {
  const { t } = useI18n()
  const theme = useMostBoxTheme()
  const styles = cardStyles[theme.mode]
  const size = formatAttachmentSize(file.size)

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={() => onToggle(file.path)}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
    >
      <View style={[styles.box, checked ? styles.boxChecked : null]}>
        {checked ? <Check size={14} color={theme.colors.onAccent} /> : null}
      </View>
      <View style={styles.rowText}>
        <Text maxFontSizeMultiplier={1.6} numberOfLines={2} style={styles.path}>
          {file.path}
        </Text>
        <Text maxFontSizeMultiplier={1.6} style={styles.meta}>
          {file.localAvailable ? `${size} · ${t('app.folder.local')}` : size}
        </Text>
      </View>
    </Pressable>
  )
})

function createStyles({ colors }: MostBoxTheme) {
  return StyleSheet.create({
    card: {
      maxHeight: '88%',
      gap: 14,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      flex: 1,
      color: colors.text,
      fontSize: 18,
      fontWeight: '700',
    },
    summary: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
    },
    action: {
      flex: 1,
    },
    list: {
      flexGrow: 0,
      flexShrink: 1,
    },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    rowPressed: {
      opacity: 0.68,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    box: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 5,
      borderWidth: 1,
      borderColor: colors.borderStrong,
    },
    boxChecked: {
      borderColor: colors.accent,
      backgroundColor: colors.accent,
    },
    path: {
      color: colors.text,
      fontSize: 14,
    },
    meta: {
      color: colors.textSecondary,
      fontSize: 12,
    },
  })
}

const cardStyles = {
  light: createStyles(lightTheme),
  dark: createStyles(darkTheme),
} as const
