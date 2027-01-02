import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { ChevronRight, Folder, X } from 'lucide-react-native'
import { useI18n } from '../../i18n'
import {
  BottomSheetCard,
  IconButton,
  MostButton,
  MostTextInput,
} from '../../ui/components'
import { useMostBoxTheme } from '../../ui/theme'
import {
  getChildFolders,
  getFileBreadcrumbs,
  normalizeFileDisplayPath,
} from './filesModel'

type SheetProps = {
  onClose: () => void
  /** Resolves to whether it worked; the sheet stays open when it did not. */
  onSubmit: (value: string) => Promise<boolean>
}

function useSubmit({ onClose, onSubmit }: SheetProps) {
  const [busy, setBusy] = useState(false)
  const submit = async (value: string) => {
    if (busy) return
    setBusy(true)
    if (await onSubmit(value)) onClose()
    else setBusy(false)
  }
  return { busy, submit }
}

function SheetHeader({
  title,
  onClose,
}: {
  title: string
  onClose: () => void
}) {
  const { t } = useI18n()
  const { colors } = useMostBoxTheme()
  return (
    <View style={styles.header}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        {title}
      </Text>
      <IconButton
        accessibilityLabel={t('common.close')}
        onPress={onClose}
        variant="ghost"
      >
        <X size={20} color={colors.textSecondary} />
      </IconButton>
    </View>
  )
}

export function RenameSheet({
  title,
  currentName,
  ...props
}: SheetProps & { title: string; currentName: string }) {
  const { t } = useI18n()
  const { busy, submit } = useSubmit(props)
  const [name, setName] = useState(currentName)
  // A slash would move the item, which has its own sheet.
  const value = name.trim()
  const valid = Boolean(value) && !/[/\\]/.test(value) && value !== currentName
  return (
    <BottomSheetCard>
      <SheetHeader onClose={props.onClose} title={title} />
      <MostTextInput
        accessibilityLabel={title}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        onChangeText={setName}
        onSubmitEditing={() => {
          if (valid) void submit(value)
        }}
        placeholder={t('files.rename.placeholder')}
        value={name}
      />
      <MostButton
        disabled={busy || !valid}
        onPress={() => void submit(value)}
        variant="primary"
      >
        {t('files.action.rename')}
      </MostButton>
    </BottomSheetCard>
  )
}

export function MoveSheet({
  count,
  allFolders,
  currentPath,
  ...props
}: SheetProps & { count: number; allFolders: string[]; currentPath: string }) {
  const { t } = useI18n()
  const { colors } = useMostBoxTheme()
  const { busy, submit } = useSubmit(props)
  const [path, setPath] = useState(currentPath)
  const target = normalizeFileDisplayPath(path)
  const folders = getChildFolders(allFolders, target)
  const crumbs = target
    ? getFileBreadcrumbs(target, t('files.move.root'))
    : [{ name: t('files.move.root'), path: '' }]
  return (
    <BottomSheetCard>
      <SheetHeader onClose={props.onClose} title={t('files.move.title')} />
      <Text style={{ color: colors.textSecondary }}>
        {t('files.select.count', { count })}
      </Text>
      <MostTextInput
        accessibilityLabel={t('files.move.title')}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setPath}
        placeholder={t('files.move.placeholder')}
        value={path}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {crumbs.map((crumb, index) => (
          <View key={crumb.path || 'root'} style={styles.crumb}>
            {index ? <ChevronRight size={14} color={colors.textMuted} /> : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => setPath(crumb.path)}
              style={styles.crumbButton}
            >
              <Text
                style={{
                  color:
                    index === crumbs.length - 1
                      ? colors.text
                      : colors.textSecondary,
                }}
              >
                {crumb.name}
              </Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.folders}>
        {folders.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>
            {t('files.move.noSubfolders')}
          </Text>
        ) : null}
        {folders.map(folder => (
          <Pressable
            accessibilityRole="button"
            key={folder.path}
            onPress={() => setPath(folder.path)}
            style={[styles.folder, { borderColor: colors.border }]}
          >
            <Folder size={18} color={colors.accent} />
            <Text
              numberOfLines={1}
              style={[styles.folderName, { color: colors.text }]}
            >
              {folder.name}
            </Text>
            <ChevronRight size={16} color={colors.textMuted} />
          </Pressable>
        ))}
      </ScrollView>
      <MostButton
        disabled={busy}
        onPress={() => void submit(target)}
        variant="primary"
      >
        {t('files.action.move')}
      </MostButton>
    </BottomSheetCard>
  )
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', flexDirection: 'row' },
  title: { flex: 1, fontSize: 18, fontWeight: '700' },
  crumb: { alignItems: 'center', flexDirection: 'row' },
  crumbButton: {
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 6,
  },
  folders: { maxHeight: 240 },
  folder: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 48,
  },
  folderName: { flex: 1, fontSize: 15 },
})
