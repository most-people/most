import { useEffect, useMemo, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  CircleAlert,
  CircleCheck,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileText,
  Film,
  Filter,
  Files,
  Folder,
  FolderInput,
  HardDriveDownload,
  Image as ImageIcon,
  MoreHorizontal,
  Music,
  Pencil,
  Save,
  Search,
  Share2,
  Square,
  SquareCheckBig,
  Star,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react-native'
import type {
  MobileCoreSnapshot,
  MobileHolding,
  SeedStatus,
} from '../../mobileCore/types'
import { getCidFileTopic } from '../../mobileCore/protocol'
import { getTransferDisplayMessage } from '../../ui/presentation'
import { useI18n, type MessageKey } from '../../i18n'
import {
  BottomSheetCard,
  IconButton,
  MostButton,
  StatusBadge,
  getGlassSurfaceStyle,
} from '../../ui/components'
import {
  darkTheme,
  lightTheme,
  type MostBoxTheme,
  useMostBoxTheme,
} from '../../ui/theme'
import {
  filterHoldings,
  getChildFolders,
  getFileBreadcrumbs,
  getFileFolders,
  getHoldingsForPath,
  getMovedFiles,
  parseFileDisplayPath,
  type FileFilter,
  type FileFolder,
} from './filesModel'
import { MoveSheet, RenameSheet } from './LibrarySheets'
import { canPreviewFile, getPreviewKind } from './previewModel'
import { FeedbackModalHost } from '../../ui/feedback'

export type FilesScreenProps = {
  detailRequest: { cid: string; token: number } | null
  snapshot: MobileCoreSnapshot
  copiedCid: string | null
  deletingCid: string | null
  exportingCid: string | null
  actionDisabled: boolean
  receiveDisabled: boolean
  sharingFolderPath: string | null
  reselectToken: number
  onPublishFile: (targetPath?: string) => void | Promise<void>
  onReceiveLink: () => void
  onOpenHolding: (holding: MobileHolding) => void | Promise<void>
  /** Native only: hands the file to another app. */
  onOpenExternally?: (holding: MobileHolding) => void | Promise<void>
  /** These resolve to whether it worked, after telling the user if not. */
  onMoveFiles: (
    files: Array<{ cid: string; fileName: string }>,
    renamed: boolean
  ) => Promise<boolean>
  onRenameFolder: (oldPath: string, newPath: string) => Promise<boolean>
  onSetStarred: (cids: string[], starred: boolean) => Promise<boolean>
  onDeleteHoldings: (holdings: MobileHolding[], onDone: () => void) => void
  onCopyHoldingLink: (holding: MobileHolding) => void | Promise<void>
  onDeleteHolding: (holding: MobileHolding) => void
  onDownloadHolding: (holding: MobileHolding) => void
  onShareFolder: (folder: FileFolder) => void | Promise<void>
  onSaveHolding: (holding: MobileHolding) => void | Promise<void>
  onShareHolding: (holding: MobileHolding) => void | Promise<void>
}

type LibraryAction =
  | { type: 'move'; cids: string[] }
  | { type: 'renameFile'; holding: MobileHolding }
  | { type: 'renameFolder'; path: string }

const FILE_ICONS = {
  image: ImageIcon,
  video: Film,
  audio: Music,
  pdf: FileText,
  docx: FileText,
  text: FileText,
  unknown: File,
}

const SEED_LABELS: Record<SeedStatus, MessageKey> = {
  queued: 'node.seed.queued',
  joining: 'node.seed.joining',
  active: 'node.seed.active',
  paused: 'node.seed.paused',
  error: 'node.seed.error',
}

function formatBytes(size: number) {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

function canPreview(holding: MobileHolding) {
  return (
    holding.kind !== 'collection' &&
    holding.localAvailable !== false &&
    canPreviewFile(holding.fileName, holding.size)
  )
}

function getSeedTone(status: SeedStatus) {
  if (status === 'active') return 'success' as const
  if (status === 'error') return 'danger' as const
  if (status === 'queued' || status === 'joining') return 'warning' as const
  return 'muted' as const
}

export function FilesScreen({
  detailRequest,
  snapshot,
  copiedCid,
  deletingCid,
  exportingCid,
  actionDisabled,
  receiveDisabled,
  sharingFolderPath,
  reselectToken,
  onPublishFile,
  onReceiveLink,
  onOpenHolding,
  onOpenExternally,
  onMoveFiles,
  onRenameFolder,
  onSetStarred,
  onDeleteHoldings,
  onCopyHoldingLink,
  onDeleteHolding,
  onDownloadHolding,
  onShareFolder,
  onSaveHolding,
  onShareHolding,
}: FilesScreenProps) {
  const { t, locale } = useI18n()
  const theme = useMostBoxTheme()
  const styles = fileStyles[theme.mode]
  const scrollRef = useRef<ScrollView | null>(null)
  const handledDetailRequestTokenRef = useRef(0)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FileFilter>('all')
  const [currentPath, setCurrentPath] = useState('')
  const [selectedCid, setSelectedCid] = useState('')
  const [action, setAction] = useState<LibraryAction | null>(null)
  const [checkedCids, setCheckedCids] = useState<string[]>([])
  const isRemote = snapshot.node.mode === 'remote'
  const holdings = snapshot.holdings
  const libraryHoldings = useMemo(
    () => holdings.filter(holding => !holding.folderShare),
    [holdings]
  )
  const folderShares = useMemo(
    () => holdings.filter(holding => holding.folderShare),
    [holdings]
  )

  useEffect(() => {
    if (reselectToken > 0) {
      scrollRef.current?.scrollTo({ animated: true, y: 0 })
    }
  }, [reselectToken])

  useEffect(() => {
    if (!detailRequest) return
    if (handledDetailRequestTokenRef.current === detailRequest.token) return
    if (!snapshot.holdings.some(item => item.cid === detailRequest.cid)) return

    handledDetailRequestTokenRef.current = detailRequest.token
    setSelectedCid(detailRequest.cid)
  }, [detailRequest, snapshot.holdings])

  const selectedHolding = useMemo(
    () => holdings.find(item => item.cid === selectedCid) || null,
    [holdings, selectedCid]
  )
  const selectedFileNeedsDownload = selectedHolding?.localAvailable === false
  const selectedFileIsCollection = selectedHolding?.kind === 'collection'
  const allFolders = useMemo(
    () => getFileFolders(libraryHoldings),
    [libraryHoldings]
  )
  const currentFolders = useMemo(
    () => getChildFolders(allFolders, currentPath),
    [allFolders, currentPath]
  )
  const filteredHoldings = useMemo(
    () => filterHoldings(libraryHoldings, query, filter),
    [filter, libraryHoldings, query]
  )
  const visibleHoldings = useMemo(
    () =>
      query.trim() || filter === 'starred'
        ? filteredHoldings
        : getHoldingsForPath(filteredHoldings, currentPath),
    [currentPath, filter, filteredHoldings, query]
  )
  const visibleFolders = useMemo(() => {
    if (filter === 'starred') return []
    const normalizedQuery = query.trim().toLocaleLowerCase()
    if (!normalizedQuery) return currentFolders
    return currentFolders.filter(folder =>
      folder.name.toLocaleLowerCase().includes(normalizedQuery)
    )
  }, [currentFolders, filter, query])
  const folderSharesByPath = useMemo(
    () => new Map(folderShares.map(holding => [holding.fileName, holding])),
    [folderShares]
  )
  const orphanFolderShares = useMemo(() => {
    if (currentPath || filter === 'starred') return []
    const normalizedQuery = query.trim().toLocaleLowerCase()
    return folderShares.filter(
      holding =>
        !allFolders.includes(holding.fileName) &&
        (!normalizedQuery ||
          holding.fileName.toLocaleLowerCase().includes(normalizedQuery))
    )
  }, [allFolders, currentPath, filter, folderShares, query])
  const displayedHoldings = useMemo(
    () => [...visibleHoldings, ...orphanFolderShares],
    [orphanFolderShares, visibleHoldings]
  )
  const breadcrumbs = useMemo(
    () => getFileBreadcrumbs(currentPath, t('files.section.library')),
    [currentPath, t]
  )

  useEffect(() => {
    setCurrentPath('')
    setFilter('all')
  }, [isRemote])

  useEffect(() => {
    if (currentPath && !allFolders.includes(currentPath)) setCurrentPath('')
  }, [allFolders, currentPath])

  const closeDetails = () => setSelectedCid('')

  // Only what is still in the library counts as selected.
  const checkedHoldings = useMemo(
    () => libraryHoldings.filter(item => checkedCids.includes(item.cid)),
    [checkedCids, libraryHoldings]
  )
  const checking = checkedHoldings.length > 0
  const toggleChecked = (cid: string) =>
    setCheckedCids(current =>
      current.includes(cid)
        ? current.filter(item => item !== cid)
        : [...current, cid]
    )
  const allStarred = checkedHoldings.every(item => item.starred)

  const openFolder = (path: string) => {
    setCheckedCids([])
    setCurrentPath(path)
  }

  const startAction = (next: LibraryAction) => {
    closeDetails()
    setAction(next)
  }

  const pressHolding = (holding: MobileHolding) => {
    if (checking && !holding.folderShare) toggleChecked(holding.cid)
    else if (canPreview(holding)) void onOpenHolding(holding)
    else setSelectedCid(holding.cid)
  }

  const requestDelete = (holding: MobileHolding) => {
    onDeleteHolding(holding)
  }

  return (
    <>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.primaryActions}>
          <MostButton
            disabled={actionDisabled}
            icon={<Upload size={19} color={theme.colors.onAccent} />}
            onPress={() => onPublishFile(currentPath)}
            style={styles.primaryAction}
            variant="primary"
          >
            {t('node.action.publish')}
          </MostButton>
          <MostButton
            disabled={actionDisabled || receiveDisabled}
            icon={<Download size={19} color={theme.colors.accent} />}
            onPress={onReceiveLink}
            style={styles.primaryAction}
          >
            {t('node.action.receive')}
          </MostButton>
        </View>

        {snapshot.transfers
          .filter(transfer => transfer.status === 'running')
          .map(transfer => (
            <Text
              key={transfer.id}
              style={styles.emptyBody}
              accessibilityLiveRegion="polite"
            >
              {transfer.fileName}:{' '}
              {getTransferDisplayMessage(
                transfer.message,
                transfer.status,
                locale
              )}
            </Text>
          ))}

        <View
          style={[
            styles.section,
            libraryHoldings.length + folderShares.length === 0
              ? styles.emptyFilesSection
              : null,
          ]}
        >
          {libraryHoldings.length + folderShares.length ? (
            <View style={styles.finder}>
              <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                  <Search size={18} color={theme.colors.textMuted} />
                  <TextInput
                    accessibilityLabel={t('files.search.a11y')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={setQuery}
                    placeholder={t('files.search.placeholder')}
                    placeholderTextColor={theme.colors.textMuted}
                    style={styles.searchInput}
                    value={query}
                  />
                  {query ? (
                    <IconButton
                      accessibilityLabel={t('files.search.clear')}
                      onPress={() => setQuery('')}
                      style={styles.clearButton}
                      variant="ghost"
                    >
                      <X size={17} color={theme.colors.textMuted} />
                    </IconButton>
                  ) : null}
                </View>
                {!isRemote ? (
                  <View style={styles.filterIcon}>
                    <Filter size={18} color={theme.colors.accent} />
                  </View>
                ) : null}
              </View>

              <View accessibilityRole="tablist" style={styles.filters}>
                {(isRemote
                  ? (['all', 'starred'] as const)
                  : (['all', 'starred', 'active', 'attention'] as const)
                ).map(item => (
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected: filter === item }}
                    key={item}
                    onPress={() => {
                      setCheckedCids([])
                      setFilter(item)
                    }}
                    style={({ pressed }) => [
                      styles.filter,
                      filter === item ? styles.filterActive : null,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.filterText,
                        filter === item ? styles.filterTextActive : null,
                      ]}
                    >
                      {t(`files.filter.${item}` as MessageKey)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {breadcrumbs.length && filter !== 'starred' ? (
            <ScrollView
              contentContainerStyle={styles.breadcrumbs}
              horizontal
              showsHorizontalScrollIndicator={false}
            >
              {breadcrumbs.map((breadcrumb, index) => {
                const current = index === breadcrumbs.length - 1
                return (
                  <View
                    key={breadcrumb.path || 'root'}
                    style={styles.crumbItem}
                  >
                    {index ? (
                      <ChevronRight size={14} color={theme.colors.textMuted} />
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      disabled={current}
                      onPress={() => openFolder(breadcrumb.path)}
                      style={({ pressed }) => [
                        styles.crumbButton,
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      {index === 0 ? (
                        <Files size={15} color={theme.colors.accent} />
                      ) : null}
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.crumbText,
                          current ? styles.crumbTextCurrent : null,
                        ]}
                      >
                        {breadcrumb.name}
                      </Text>
                    </Pressable>
                    {current ? (
                      <IconButton
                        accessibilityLabel={t('files.rename.folderTitle')}
                        onPress={() =>
                          startAction({
                            type: 'renameFolder',
                            path: currentPath,
                          })
                        }
                        style={styles.crumbEdit}
                        variant="ghost"
                      >
                        <Pencil size={14} color={theme.colors.accent} />
                      </IconButton>
                    ) : null}
                  </View>
                )
              })}
            </ScrollView>
          ) : null}

          {displayedHoldings.length || visibleFolders.length ? (
            <View style={styles.fileList}>
              {visibleFolders.map(folder => {
                const folderShare = folderSharesByPath.get(folder.path)
                return (
                  <View key={folder.path} style={styles.fileRow}>
                    <Pressable
                      accessibilityHint={t('files.folder.openHint')}
                      accessibilityRole="button"
                      onPress={() => openFolder(folder.path)}
                      style={({ pressed }) => [
                        styles.folderPressTarget,
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <View style={styles.folderIcon}>
                        <Folder size={21} color={theme.colors.accent} />
                      </View>
                      <View style={styles.fileMain}>
                        <Text numberOfLines={2} style={styles.fileName}>
                          {folder.name}
                        </Text>
                        <Text style={styles.fileMeta}>
                          {t(
                            sharingFolderPath === folder.path
                              ? 'files.folder.sharing'
                              : 'files.folder.type'
                          )}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={theme.colors.textMuted} />
                    </Pressable>
                    <IconButton
                      accessibilityLabel={t('files.folder.shareLabel', {
                        name: folder.name,
                      })}
                      disabled={Boolean(sharingFolderPath)}
                      onPress={() => onShareFolder(folder)}
                      style={styles.folderActionButton}
                      variant="ghost"
                    >
                      <Share2 size={17} color={theme.colors.accent} />
                    </IconButton>
                    {folderShare ? (
                      <IconButton
                        accessibilityLabel={t(
                          'files.folder.shareDetailsLabel',
                          { name: folder.name }
                        )}
                        onPress={() => setSelectedCid(folderShare.cid)}
                        style={styles.folderActionButton}
                        variant="ghost"
                      >
                        <MoreHorizontal
                          size={18}
                          color={theme.colors.textMuted}
                        />
                      </IconButton>
                    ) : null}
                  </View>
                )
              })}
              {displayedHoldings.map(holding => {
                const { name } = parseFileDisplayPath(holding.fileName)
                const checked = checkedCids.includes(holding.cid)
                const FileIcon =
                  holding.kind === 'collection'
                    ? Folder
                    : FILE_ICONS[getPreviewKind(name)]
                return (
                  <View
                    key={holding.cid}
                    style={[
                      styles.fileRow,
                      checked ? styles.fileRowChecked : null,
                    ]}
                  >
                    <Pressable
                      accessibilityHint={t(
                        canPreview(holding)
                          ? 'files.previewHint'
                          : 'files.details.hint'
                      )}
                      accessibilityRole={checking ? 'checkbox' : 'button'}
                      accessibilityState={checking ? { checked } : undefined}
                      onLongPress={() => {
                        if (!holding.folderShare) toggleChecked(holding.cid)
                      }}
                      onPress={() => pressHolding(holding)}
                      style={({ pressed }) => [
                        styles.folderPressTarget,
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <View style={styles.fileIcon}>
                        {checking && !holding.folderShare ? (
                          checked ? (
                            <SquareCheckBig
                              size={20}
                              color={theme.colors.accent}
                            />
                          ) : (
                            <Square size={20} color={theme.colors.textMuted} />
                          )
                        ) : (
                          <FileIcon size={20} color={theme.colors.accent} />
                        )}
                      </View>
                      <View style={styles.fileMain}>
                        <Text numberOfLines={2} style={styles.fileName}>
                          {name}
                        </Text>
                        <View style={styles.fileMetaRow}>
                          {holding.starred ? (
                            <Star
                              size={12}
                              color={theme.colors.warning}
                              fill={theme.colors.warning}
                            />
                          ) : null}
                          <Text numberOfLines={1} style={styles.fileMeta}>
                            {holding.kind === 'collection'
                              ? t('files.collection.meta', {
                                  count: holding.fileCount || 0,
                                  size: formatBytes(holding.size),
                                })
                              : formatBytes(holding.size)}
                          </Text>
                        </View>
                      </View>
                      {!isRemote ? (
                        <StatusBadge
                          label={t(SEED_LABELS[holding.status])}
                          tone={getSeedTone(holding.status)}
                        />
                      ) : null}
                    </Pressable>
                    {checking ? null : (
                      <IconButton
                        accessibilityLabel={t('files.details.open', { name })}
                        onPress={() => setSelectedCid(holding.cid)}
                        style={styles.folderActionButton}
                        variant="ghost"
                      >
                        <MoreHorizontal
                          size={18}
                          color={theme.colors.textMuted}
                        />
                      </IconButton>
                    )}
                  </View>
                )
              })}
            </View>
          ) : (
            <View style={styles.emptyState}>
              {libraryHoldings.length + folderShares.length ? (
                <Search size={28} color={theme.colors.textMuted} />
              ) : (
                <HardDriveDownload size={28} color={theme.colors.textMuted} />
              )}
              <Text style={styles.emptyTitle}>
                {t(
                  libraryHoldings.length + folderShares.length
                    ? 'files.empty.searchTitle'
                    : isRemote
                      ? 'files.empty.libraryTitle'
                      : 'node.empty.filesTitle'
                )}
              </Text>
              <Text style={styles.emptyBody}>
                {t(
                  libraryHoldings.length + folderShares.length
                    ? 'files.empty.searchBody'
                    : isRemote
                      ? 'files.empty.libraryBody'
                      : 'node.empty.filesBody'
                )}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {checking ? (
        <View style={styles.batchBar}>
          <IconButton
            accessibilityLabel={t('files.select.cancel')}
            onPress={() => setCheckedCids([])}
            variant="ghost"
          >
            <X size={20} color={theme.colors.textSecondary} />
          </IconButton>
          <Text
            accessibilityLiveRegion="polite"
            numberOfLines={1}
            style={styles.batchCount}
          >
            {t('files.select.count', { count: checkedHoldings.length })}
          </Text>
          <IconButton
            accessibilityLabel={t(
              allStarred ? 'files.action.unstar' : 'files.action.star'
            )}
            onPress={() => {
              void onSetStarred(
                checkedHoldings.map(item => item.cid),
                !allStarred
              ).then(done => {
                if (done) setCheckedCids([])
              })
            }}
          >
            <Star
              size={18}
              color={theme.colors.accent}
              fill={allStarred ? theme.colors.accent : 'none'}
            />
          </IconButton>
          <IconButton
            accessibilityLabel={t('files.action.move')}
            onPress={() =>
              startAction({
                type: 'move',
                cids: checkedHoldings.map(item => item.cid),
              })
            }
          >
            <FolderInput size={18} color={theme.colors.accent} />
          </IconButton>
          <IconButton
            accessibilityLabel={t('common.delete')}
            disabled={Boolean(deletingCid)}
            onPress={() =>
              onDeleteHoldings(checkedHoldings, () => setCheckedCids([]))
            }
          >
            <Trash2 size={18} color={theme.colors.danger} />
          </IconButton>
        </View>
      ) : null}

      <Modal
        animationType="slide"
        onRequestClose={() => setAction(null)}
        transparent
        visible={Boolean(action)}
      >
        <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
          <Pressable
            accessibilityLabel={t('common.close')}
            accessibilityRole="button"
            onPress={() => setAction(null)}
            style={StyleSheet.absoluteFill}
          />
          {action ? renderAction(action) : null}
        </KeyboardAvoidingView>
        <FeedbackModalHost />
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={closeDetails}
        transparent
        visible={Boolean(selectedHolding)}
      >
        <View style={styles.overlay}>
          <Pressable
            accessibilityLabel={t('common.close')}
            accessibilityRole="button"
            onPress={closeDetails}
            style={StyleSheet.absoluteFill}
          />
          <BottomSheetCard style={styles.detailsCard}>
            <View style={styles.detailsHeader}>
              <View style={styles.detailsTitleGroup}>
                {selectedFileIsCollection ? (
                  <Folder size={21} color={theme.colors.accent} />
                ) : (
                  <File size={20} color={theme.colors.accent} />
                )}
                <Text numberOfLines={2} style={styles.detailsTitle}>
                  {selectedHolding
                    ? parseFileDisplayPath(selectedHolding.fileName).name
                    : ''}
                </Text>
              </View>
              <IconButton
                accessibilityLabel={t('common.close')}
                onPress={closeDetails}
                variant="ghost"
              >
                <X size={20} color={theme.colors.textSecondary} />
              </IconButton>
            </View>

            {selectedHolding ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.detailsBody}>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryText}>
                      {selectedFileIsCollection
                        ? t('files.collection.meta', {
                            count: selectedHolding.fileCount || 0,
                            size: formatBytes(selectedHolding.size),
                          })
                        : formatBytes(selectedHolding.size)}
                    </Text>
                    {!isRemote ? (
                      <StatusBadge
                        label={t(SEED_LABELS[selectedHolding.status])}
                        tone={getSeedTone(selectedHolding.status)}
                      />
                    ) : null}
                  </View>

                  <View style={styles.cidBlock}>
                    <Text style={styles.fieldLabel}>CID</Text>
                    <Text selectable style={styles.cidText}>
                      {selectedHolding.cid}
                    </Text>
                  </View>
                  {parseFileDisplayPath(selectedHolding.fileName).folder ? (
                    <View style={styles.cidBlock}>
                      <Text style={styles.fieldLabel}>
                        {t('files.details.path')}
                      </Text>
                      <Text selectable style={styles.topicText}>
                        {parseFileDisplayPath(selectedHolding.fileName).folder}
                      </Text>
                    </View>
                  ) : null}
                  {!isRemote ? (
                    <>
                      <View style={styles.cidBlock}>
                        <Text style={styles.fieldLabel}>Topic</Text>
                        <Text selectable style={styles.topicText}>
                          {Array.from(
                            getCidFileTopic(selectedHolding.cid),
                            byte => byte.toString(16).padStart(2, '0')
                          ).join('')}
                        </Text>
                      </View>

                      <View style={styles.networkGrid}>
                        <View style={styles.networkItem}>
                          {selectedHolding.topicJoined ? (
                            <CircleCheck
                              size={18}
                              color={theme.colors.success}
                            />
                          ) : (
                            <CircleAlert
                              size={18}
                              color={theme.colors.warning}
                            />
                          )}
                          <Text style={styles.networkLabel}>
                            {t(
                              selectedHolding.topicJoined
                                ? 'node.holding.topicJoined'
                                : 'node.holding.topicWaiting'
                            )}
                          </Text>
                        </View>
                        <View style={styles.networkItem}>
                          <Wifi size={18} color={theme.colors.info} />
                          <Text style={styles.networkLabel}>
                            {t(
                              selectedHolding.peerCount === 1
                                ? 'files.details.peers.one'
                                : 'files.details.peers',
                              {
                                count: selectedHolding.peerCount,
                              }
                            )}
                          </Text>
                        </View>
                      </View>
                    </>
                  ) : null}

                  <View style={styles.actionGrid}>
                    {selectedFileNeedsDownload ? (
                      <MostButton
                        disabled={actionDisabled || receiveDisabled}
                        icon={
                          <Download size={17} color={theme.colors.onAccent} />
                        }
                        onPress={() => {
                          closeDetails()
                          onDownloadHolding(selectedHolding)
                        }}
                        style={styles.detailAction}
                        variant="primary"
                      >
                        {t('files.action.downloadToLibrary')}
                      </MostButton>
                    ) : selectedFileIsCollection ? (
                      <MostButton
                        icon={
                          copiedCid === selectedHolding.cid ? (
                            <CircleCheck
                              size={17}
                              color={theme.colors.success}
                            />
                          ) : (
                            <Copy size={17} color={theme.colors.accent} />
                          )
                        }
                        onPress={() => onCopyHoldingLink(selectedHolding)}
                        style={styles.detailAction}
                      >
                        {t(
                          copiedCid === selectedHolding.cid
                            ? 'node.action.copied'
                            : 'node.action.copyLink'
                        )}
                      </MostButton>
                    ) : (
                      <>
                        {canPreview(selectedHolding) ? (
                          <MostButton
                            disabled={exportingCid === selectedHolding.cid}
                            icon={
                              <Eye size={17} color={theme.colors.onAccent} />
                            }
                            onPress={() => {
                              closeDetails()
                              void onOpenHolding(selectedHolding)
                            }}
                            style={styles.detailAction}
                            variant="primary"
                          >
                            {t('files.action.preview')}
                          </MostButton>
                        ) : null}
                        {onOpenExternally ? (
                          <MostButton
                            disabled={exportingCid === selectedHolding.cid}
                            icon={
                              <ExternalLink
                                size={17}
                                color={theme.colors.accent}
                              />
                            }
                            onPress={() => onOpenExternally(selectedHolding)}
                            style={styles.detailAction}
                          >
                            {t('files.action.open')}
                          </MostButton>
                        ) : null}
                        <MostButton
                          icon={
                            copiedCid === selectedHolding.cid ? (
                              <CircleCheck
                                size={17}
                                color={theme.colors.success}
                              />
                            ) : (
                              <Copy size={17} color={theme.colors.accent} />
                            )
                          }
                          onPress={() => onCopyHoldingLink(selectedHolding)}
                          style={styles.detailAction}
                        >
                          {t(
                            copiedCid === selectedHolding.cid
                              ? 'node.action.copied'
                              : 'node.action.copyLink'
                          )}
                        </MostButton>
                        <MostButton
                          disabled={exportingCid === selectedHolding.cid}
                          icon={
                            <Share2 size={17} color={theme.colors.accent} />
                          }
                          onPress={() => onShareHolding(selectedHolding)}
                          style={styles.detailAction}
                        >
                          {t('common.share')}
                        </MostButton>
                        <MostButton
                          disabled={exportingCid === selectedHolding.cid}
                          icon={<Save size={17} color={theme.colors.accent} />}
                          onPress={() => onSaveHolding(selectedHolding)}
                          style={styles.detailAction}
                        >
                          {Platform.OS === 'ios'
                            ? t('node.action.saveToFiles')
                            : t('common.save')}
                        </MostButton>
                      </>
                    )}
                    {selectedHolding.folderShare ? null : (
                      <>
                        <MostButton
                          icon={
                            <Star
                              size={17}
                              color={theme.colors.accent}
                              fill={
                                selectedHolding.starred
                                  ? theme.colors.accent
                                  : 'none'
                              }
                            />
                          }
                          onPress={() =>
                            void onSetStarred(
                              [selectedHolding.cid],
                              !selectedHolding.starred
                            )
                          }
                          style={styles.detailAction}
                        >
                          {t(
                            selectedHolding.starred
                              ? 'files.action.unstar'
                              : 'files.action.star'
                          )}
                        </MostButton>
                        <MostButton
                          icon={
                            <Pencil size={17} color={theme.colors.accent} />
                          }
                          onPress={() =>
                            startAction({
                              type: 'renameFile',
                              holding: selectedHolding,
                            })
                          }
                          style={styles.detailAction}
                        >
                          {t('files.action.rename')}
                        </MostButton>
                        <MostButton
                          icon={
                            <FolderInput
                              size={17}
                              color={theme.colors.accent}
                            />
                          }
                          onPress={() =>
                            startAction({
                              type: 'move',
                              cids: [selectedHolding.cid],
                            })
                          }
                          style={styles.detailAction}
                        >
                          {t('files.action.move')}
                        </MostButton>
                      </>
                    )}
                  </View>

                  <MostButton
                    disabled={
                      deletingCid === selectedHolding.cid ||
                      exportingCid === selectedHolding.cid
                    }
                    icon={<Trash2 size={17} color={theme.colors.danger} />}
                    labelStyle={styles.deleteButtonLabel}
                    onPress={() => requestDelete(selectedHolding)}
                    style={styles.deleteButton}
                    variant="ghost"
                  >
                    {deletingCid === selectedHolding.cid
                      ? t('node.action.deleting')
                      : t('common.delete')}
                  </MostButton>
                </View>
              </ScrollView>
            ) : null}
          </BottomSheetCard>
        </View>
        <FeedbackModalHost />
      </Modal>
    </>
  )

  function renderAction(current: LibraryAction) {
    const close = () => setAction(null)
    if (current.type === 'move') {
      return (
        <MoveSheet
          allFolders={allFolders}
          count={current.cids.length}
          currentPath={currentPath}
          onClose={close}
          onSubmit={async folder => {
            const files = getMovedFiles(holdings, current.cids, folder)
            const moved = await onMoveFiles(files, false)
            if (moved) setCheckedCids([])
            return moved
          }}
        />
      )
    }
    const path =
      current.type === 'renameFolder' ? current.path : current.holding.fileName
    const { folder, name } = parseFileDisplayPath(path)
    return (
      <RenameSheet
        currentName={name}
        onClose={close}
        onSubmit={async newName => {
          const newPath = folder ? `${folder}/${newName}` : newName
          if (current.type === 'renameFile') {
            return onMoveFiles(
              [{ cid: current.holding.cid, fileName: newPath }],
              true
            )
          }
          const renamed = await onRenameFolder(path, newPath)
          if (renamed) setCurrentPath(newPath)
          return renamed
        }}
        title={t(
          current.type === 'renameFolder'
            ? 'files.rename.folderTitle'
            : 'files.rename.fileTitle'
        )}
      />
    )
  }
}

function createStyles(theme: MostBoxTheme) {
  const { colors, radii } = theme
  return StyleSheet.create({
    content: {
      flexGrow: 1,
      gap: 16,
      paddingBottom: 32,
    },
    primaryActions: {
      flexDirection: 'row',
      gap: 10,
      marginHorizontal: 20,
      marginTop: 16,
    },
    primaryAction: {
      flex: 1,
      minHeight: 52,
      minWidth: 0,
    },
    section: {
      ...getGlassSurfaceStyle(theme, 'subtle'),
      gap: 12,
      marginHorizontal: 20,
      padding: 14,
    },
    emptyFilesSection: { flex: 1 },
    finder: { gap: 8 },
    searchRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    searchBox: {
      alignItems: 'center',
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      flex: 1,
      flexDirection: 'row',
      minHeight: 48,
      paddingLeft: 12,
    },
    searchInput: {
      color: theme.colors.text,
      flex: 1,
      fontSize: 15,
      minHeight: 44,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    clearButton: {
      borderWidth: 0,
      height: 42,
      width: 42,
    },
    filterIcon: {
      alignItems: 'center',
      backgroundColor: colors.accentSoft,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    filters: {
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      flexDirection: 'row',
      padding: 3,
    },
    breadcrumbs: {
      alignItems: 'center',
      minHeight: 34,
      paddingRight: 8,
    },
    crumbItem: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 3,
    },
    crumbButton: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 5,
      minHeight: 34,
      paddingHorizontal: 6,
    },
    crumbText: {
      color: colors.textSecondary,
      fontSize: 13,
      maxWidth: 180,
    },
    crumbTextCurrent: {
      color: colors.text,
      fontWeight: '700',
    },
    filter: {
      alignItems: 'center',
      borderRadius: radii.small,
      flex: 1,
      justifyContent: 'center',
      minHeight: 38,
      paddingHorizontal: 8,
    },
    filterActive: {
      backgroundColor: colors.accentSoft,
    },
    filterText: {
      color: colors.textSecondary,
      fontSize: 13,
      fontWeight: '600',
    },
    filterTextActive: {
      color: colors.accent,
    },
    fileList: {
      gap: 10,
    },
    fileRow: {
      alignItems: 'flex-start',
      backgroundColor: colors.glassSubtle,
      borderColor: colors.border,
      borderRadius: radii.medium,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      minHeight: 72,
      padding: 12,
    },
    fileRowChecked: { borderColor: colors.accent },
    fileMetaRow: { alignItems: 'center', flexDirection: 'row', gap: 4 },
    crumbEdit: { height: 34, width: 34 },
    batchBar: {
      ...getGlassSurfaceStyle(theme, 'elevated'),
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      marginBottom: 10,
      marginHorizontal: 20,
      padding: 8,
    },
    batchCount: { color: colors.text, flex: 1, fontSize: 14 },
    fileIcon: {
      alignItems: 'center',
      backgroundColor: colors.accentSoft,
      borderRadius: radii.medium,
      height: 38,
      justifyContent: 'center',
      width: 38,
    },
    folderIcon: {
      alignItems: 'center',
      backgroundColor: colors.accentSoft,
      borderRadius: radii.medium,
      height: 38,
      justifyContent: 'center',
      width: 38,
    },
    folderPressTarget: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 10,
      minWidth: 0,
    },
    folderActionButton: {
      borderWidth: 0,
      height: 42,
      width: 42,
    },
    fileMain: {
      flex: 1,
      gap: 4,
      minWidth: 0,
    },
    fileName: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '700',
      lineHeight: 21,
    },
    fileMeta: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    emptyState: {
      alignItems: 'center',
      flex: 1,
      gap: 8,
      justifyContent: 'center',
      minHeight: 180,
      paddingHorizontal: 20,
      paddingVertical: 24,
    },
    emptyTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
      textAlign: 'center',
    },
    emptyBody: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      maxWidth: 280,
      textAlign: 'center',
    },
    overlay: {
      backgroundColor: theme.colors.overlay,
      flex: 1,
      justifyContent: 'flex-end',
    },
    detailsCard: {
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
      borderRadius: theme.radii.small,
      maxHeight: '88%',
      maxWidth: '100%',
      padding: 18,
    },
    detailsHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    detailsTitleGroup: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 10,
    },
    detailsTitle: {
      color: theme.colors.text,
      flex: 1,
      fontSize: 18,
      fontWeight: '700',
      lineHeight: 24,
    },
    detailsBody: {
      gap: 16,
      paddingBottom: 10,
    },
    summaryRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    summaryText: {
      color: theme.colors.textSecondary,
      flex: 1,
      fontSize: 14,
    },
    cidBlock: {
      backgroundColor: theme.colors.surfaceSubtle,
      borderColor: theme.colors.border,
      borderRadius: theme.radii.small,
      borderWidth: 1,
      gap: 7,
      padding: 12,
    },
    fieldLabel: {
      color: theme.colors.textMuted,
      fontSize: 11,
      fontWeight: '700',
    },
    cidText: {
      color: theme.colors.textSecondary,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      fontSize: 12,
      lineHeight: 18,
    },
    topicText: {
      color: theme.colors.textSecondary,
      fontFamily: Platform.select({
        android: 'monospace',
        default: 'Courier',
      }),
      fontSize: 11,
      lineHeight: 17,
    },
    networkGrid: {
      flexDirection: 'row',
      gap: 10,
    },
    networkItem: {
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceSubtle,
      borderRadius: theme.radii.small,
      flex: 1,
      flexDirection: 'row',
      gap: 8,
      minHeight: 52,
      padding: 10,
    },
    networkLabel: {
      color: theme.colors.textSecondary,
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
    },
    actionGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    detailAction: {
      flexBasis: 120,
      flexGrow: 1,
      minWidth: 0,
    },
    deleteButton: {
      borderColor: theme.colors.danger,
      borderWidth: 1,
    },
    deleteButtonLabel: {
      color: theme.colors.danger,
    },
    pressed: {
      opacity: 0.7,
    },
  })
}

const fileStyles = {
  light: createStyles(lightTheme),
  dark: createStyles(darkTheme),
}
