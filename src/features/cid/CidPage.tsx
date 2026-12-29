import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
} from '@tanstack/react-router'
import { QRCodeCanvas } from 'qrcode.react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderInput,
  FolderOpen,
  HardDrive,
  Loader2,
  LogIn,
  QrCode,
  RefreshCw,
  Server,
  WifiOff,
  XCircle,
} from 'lucide-react'

import {
  DEFAULT_DOWNLOAD_CHECK_TIMEOUT_MS,
  fileApi,
  getDownloadCheckErrorMessage,
  type CollectionFileRecord,
  type DownloadCheckResponse,
} from '~/lib/fileApi'
import { formatBytes } from '~/lib/format'
import { getLocalizedDownloadLinkValidationMessage } from '~/lib/i18n/downloadValidation'
import { FeedbackLink } from '~/components/FeedbackLink'
import { MarketingHeader } from '~/components/MarketingHeader'
import { ReceiverDownloadOption } from '~/components/DownloadOptions'
import { useCountdownSeconds, useIsDesktopClient } from '~/hooks'
import { copyText } from '~/lib/copyText'
import { useI18n } from '~/lib/i18n'
import { isChatAppBrowser } from '~/lib/downloadOptions'
import { buildCidShareLink, buildMostLinkFromRoute } from '~/lib/shareLink'
import {
  normalizeDownloadErrorPayload,
  type DownloadEventPayload,
} from '~/lib/downloadTasks'
import { useAppStore } from '~/stores/useAppStore'
import { useUserStore } from '~/stores/userStore'
import { buildConnectHref, buildLoginHref } from '~/lib/accessRedirect'
import { getApiErrorPayload } from '~server/src/utils/api'
import { getApiErrorMessage } from '~/lib/apiError'
import { parseMostLink } from '~server/src/core/mostLink.js'

type CheckStatus =
  | 'idle'
  | 'waiting-backend'
  | 'login-required'
  | 'backend-missing'
  | 'checking'
  | 'available'
  | 'local-available'
  | 'already-local'
  | 'error'

type DownloadStatus =
  | 'idle'
  | 'starting'
  | 'downloading'
  | 'partial'
  | 'completed'
  | 'error'
  | 'cancelled'

type CheckState = {
  status: CheckStatus
  message: string
  errorCode?: string
}

type DownloadState = {
  status: DownloadStatus
  message: string
  errorCode?: string
}

type CidProcessStepKey = 'open' | 'check' | 'verify' | 'seed'

const EMPTY_COLLECTION_FILES: NonNullable<DownloadCheckResponse['files']> = []

function isDownloadCheckFullyLocal(result: DownloadCheckResponse) {
  if (result.alreadyExists === true) return true
  if (result.kind === 'collection') {
    const fileCount = result.fileCount ?? result.files?.length ?? 0
    return fileCount > 0 && result.missingLocalCount === 0
  }
  return result.localAvailable === true
}

function isInLibrary(file: CollectionFileRecord) {
  return (file.alreadyExists ?? file.localAvailable) === true
}

function getFileNameFromSearch(searchStr: string) {
  const queryString = searchStr.startsWith('?') ? searchStr.slice(1) : searchStr
  const fileName = new URLSearchParams(queryString).get('filename')?.trim()
  return fileName || undefined
}

function getQrCodeFileName(cid: string) {
  return `mostbox-${cid.slice(0, 12)}-share-qr.png`
}

function formatDownloadPath(dataPath: string, fallback: string) {
  const cleaned = dataPath.trim().replace(/[\\/]+$/, '')
  if (!cleaned) return fallback
  return cleaned
}

function getDownloadErrorCopy(
  payload: DownloadEventPayload,
  fallbackMessage: string,
  t: ReturnType<typeof useI18n>['t']
) {
  if (
    payload.errorCode === 'COLLECTION_CHILD_UNAVAILABLE' ||
    payload.details?.kind === 'collection-child'
  ) {
    const fileName =
      payload.details?.childPath ||
      payload.details?.fileName ||
      payload.details?.childCid ||
      t('cid.errorFallback')
    const collectionName = payload.details?.collectionName || fileName

    return {
      message: t('cid.status.collectionChildUnavailable', {
        collectionName,
        fileName,
      }),
      toast: t('cid.toast.collectionChildUnavailable', { fileName }),
    }
  }

  const error = payload.error || t('cid.errorFallback')
  return {
    message: payload.error || fallbackMessage,
    toast: t('cid.toast.downloadFailed', { error }),
  }
}

function getDownloadSuccessCopy(
  payload: DownloadEventPayload,
  fallbackFileName: string,
  t: ReturnType<typeof useI18n>['t']
) {
  if (payload.kind === 'collection' && payload.partial === true) {
    const totalFiles =
      payload.selectedFileCount ?? payload.totalFiles ?? payload.fileCount ?? 0
    const downloadedFileCount =
      payload.downloadedFileCount ?? payload.completedFiles ?? 0
    const unavailableFileCount =
      payload.unavailableFileCount ??
      Math.max(totalFiles - downloadedFileCount, 0)

    if (downloadedFileCount > 0) {
      return {
        message: t('cid.status.collectionPartialComplete', {
          downloadedFileCount,
          totalFiles,
          unavailableFileCount,
        }),
        toast: t('cid.toast.collectionPartialComplete', {
          downloadedFileCount,
          totalFiles,
        }),
        toastType: 'warning',
      }
    }

    return {
      message: t('cid.status.collectionNoFilesDownloaded', {
        totalFiles,
      }),
      toast: t('cid.toast.collectionNoFilesDownloaded'),
      toastType: 'warning',
    }
  }

  return {
    message: t('cid.status.downloadComplete', {
      fileName: payload.fileName || fallbackFileName,
    }),
    toast: t('cid.toast.downloadComplete'),
    toastType: 'success',
  }
}

const OPEN_IN_APP_WAIT_MS = 1500

/** Folds the technical details away for readers who only want the file. */
function MoreInfo({
  collapsed,
  label,
  action,
  children,
}: {
  collapsed: boolean
  label: string
  action: ReactNode
  children: ReactNode
}) {
  if (!collapsed) return children

  return (
    <details className="cid-more">
      <summary>{label}</summary>
      <div className="cid-more-body">
        {children}
        <div>{action}</div>
      </div>
    </details>
  )
}

export default function CidPage() {
  const { t } = useI18n()
  const isDesktopClient = useIsDesktopClient()
  const { cid } = useParams({ from: '/cid/$cid/' })
  const searchStr = useLocation({ select: location => location.searchStr })
  const hasBackend = useAppStore(s => s.hasBackend)
  const addToast = useAppStore(s => s.addToast)
  const downloadTasksHydrated = useAppStore(s => s.downloadTasksHydrated)
  const activeDownloadTask = useAppStore(
    s => s.downloadTasks.find(task => task.cid === cid) ?? null
  )
  const latestDownloadOutcome = useAppStore(
    s => s.downloadTaskOutcomes.find(outcome => outcome.cid === cid) ?? null
  )
  const loadDownloadTasks = useAppStore(s => s.loadDownloadTasks)
  const upsertDownloadTask = useAppStore(s => s.upsertDownloadTask)
  const markDownloadTaskCancelling = useAppStore(
    s => s.markDownloadTaskCancelling
  )
  const dismissDownloadOutcome = useAppStore(s => s.dismissDownloadOutcome)
  const userIdentity = useUserStore(s => s.identity)
  const navigate = useNavigate()
  const openConnectPage = () => {
    void navigate({ href: buildConnectHref() })
  }
  const openLoginPage = () => {
    void navigate({ href: buildLoginHref() })
  }
  const [webShareLinkCopied, setWebShareLinkCopied] = useState(false)

  const [showInstall, setShowInstall] = useState(false)
  const [inChatApp] = useState(() => isChatAppBrowser(navigator.userAgent))

  const mostLink = useMemo(
    () => buildMostLinkFromRoute(cid, searchStr),
    [cid, searchStr]
  )
  const shareFileName = useMemo(
    () => getFileNameFromSearch(searchStr),
    [searchStr]
  )
  const webShareLink = useMemo(
    () => buildCidShareLink(cid, shareFileName),
    [cid, shareFileName]
  )
  // 网页查不到装没装 App，也不能靠页面是否可见来猜：系统的“打开方式”
  // 弹窗同样会让页面不可见。所以点过之后总是给出安装入口。
  const handleOpenInApp = () => {
    window.setTimeout(() => setShowInstall(true), OPEN_IN_APP_WAIT_MS)
  }
  const parsedLink = useMemo(() => parseMostLink(mostLink), [mostLink])
  const validationMessage = useMemo(
    () => getLocalizedDownloadLinkValidationMessage(mostLink, t),
    [mostLink, t]
  )
  const initialFileName = parsedLink.fileName || cid

  const [checkState, setCheckState] = useState<CheckState>({
    status: 'idle',
    message: '',
  })
  const checkRemainingSeconds = useCountdownSeconds(
    checkState.status === 'checking',
    DEFAULT_DOWNLOAD_CHECK_TIMEOUT_MS
  )
  const [checkResult, setCheckResult] = useState<DownloadCheckResponse | null>(
    null
  )
  const [downloadState, setDownloadState] = useState<DownloadState>({
    status: 'idle',
    message: '',
  })
  const [selectedCollectionPaths, setSelectedCollectionPaths] = useState<
    string[]
  >([])
  const [downloadPath, setDownloadPath] = useState('')
  const checkSeqRef = useRef(0)
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const processedOutcomeRef = useRef('')

  const taskId = activeDownloadTask?.taskId || ''
  const progress = activeDownloadTask?.progress ?? 0
  const loadedBytes = activeDownloadTask?.loadedBytes ?? null
  const totalBytes = activeDownloadTask?.totalBytes ?? null
  const collectionProgress =
    activeDownloadTask && activeDownloadTask.totalFiles > 0
      ? {
          completedFiles: activeDownloadTask.completedFiles,
          totalFiles: activeDownloadTask.totalFiles,
        }
      : null
  const fileName =
    checkResult?.fileName ||
    activeDownloadTask?.fileName ||
    latestDownloadOutcome?.fileName ||
    initialFileName
  const fileSize = checkResult?.size ?? totalBytes
  const isCollectionResult =
    checkResult?.kind === 'collection' ||
    activeDownloadTask?.kind === 'collection' ||
    latestDownloadOutcome?.kind === 'collection'
  const collectionFiles = checkResult?.files ?? EMPTY_COLLECTION_FILES
  const selectedPathSet = useMemo(
    () => new Set(selectedCollectionPaths),
    [selectedCollectionPaths]
  )
  const selectedSize = useMemo(
    () =>
      collectionFiles.reduce(
        (sum, file) =>
          selectedPathSet.has(file.path) ? sum + (file.size || 0) : sum,
        0
      ),
    [collectionFiles, selectedPathSet]
  )
  const collectionFileCount = checkResult?.fileCount ?? collectionFiles.length
  const collectionLocalCount = checkResult?.localAvailableCount ?? 0
  const collectionMissingCount =
    checkResult?.missingLocalCount ??
    Math.max(collectionFileCount - collectionLocalCount, 0)
  const isAddingLocalContent = checkState.status === 'local-available'
  const canStartDownload =
    (checkState.status === 'available' || isAddingLocalContent) &&
    (!isCollectionResult || selectedCollectionPaths.length > 0)
  const isDownloading =
    Boolean(activeDownloadTask) || downloadState.status === 'starting'
  const isPartialDownload = downloadState.status === 'partial'
  const requiresClient = !isDesktopClient && hasBackend !== true

  const displayDownloadPath = formatDownloadPath(
    downloadPath,
    t('cid.saveToFallback')
  )
  const cidProcessSteps: Array<{
    key: CidProcessStepKey
    title: string
    desc: string
  }> = [
    {
      key: 'open',
      title: t('cid.process.step.open.title'),
      desc: t('cid.process.step.open.desc'),
    },
    {
      key: 'check',
      title: t('cid.process.step.check.title'),
      desc: t('cid.process.step.check.desc'),
    },
    {
      key: 'verify',
      title: isAddingLocalContent
        ? t('cid.process.step.addLocal.title')
        : t('cid.process.step.verify.title'),
      desc: isAddingLocalContent
        ? t('cid.process.step.addLocal.desc')
        : t('cid.process.step.verify.desc'),
    },
    {
      key: 'seed',
      title: t('cid.process.step.seed.title'),
      desc: t('cid.process.step.seed.desc'),
    },
  ]
  const cidProcessActiveIndex = getCidProcessActiveIndex(
    checkState.status,
    downloadState.status,
    isAddingLocalContent
  )

  const runCheck = useCallback(
    async (preserveDownloadState = false) => {
      const seq = checkSeqRef.current + 1
      checkSeqRef.current = seq
      setSelectedCollectionPaths([])
      if (!preserveDownloadState) {
        setDownloadState({ status: 'idle', message: '' })
      }

      if (validationMessage) {
        setCheckResult(null)
        setCheckState({ status: 'error', message: validationMessage })
        return
      }

      if (hasBackend === null) {
        setCheckResult(null)
        setCheckState({
          status: 'waiting-backend',
          message: t('cid.status.waitingBackend'),
        })
        return
      }

      if (hasBackend !== true) {
        setCheckResult(null)
        setCheckState({
          status: 'backend-missing',
          message: t('cid.status.backendMissing'),
        })
        return
      }

      if (!userIdentity) {
        setCheckResult(null)
        setCheckState({
          status: 'login-required',
          message: t('cid.status.loginRequired'),
        })
        return
      }

      setCheckState({ status: 'checking', message: '' })
      setCheckResult(null)

      try {
        const result = await fileApi.checkDownload(mostLink)
        if (checkSeqRef.current !== seq) return
        setCheckResult(result)
        if (result.kind === 'collection' && result.files?.length) {
          const missingPaths = result.files
            .filter(file => !isInLibrary(file))
            .map(file => file.path)
          setSelectedCollectionPaths(
            missingPaths.length > 0
              ? missingPaths
              : result.files.map(file => file.path)
          )
        }
        const isCollection = result.kind === 'collection'
        const isFullyLocal = isDownloadCheckFullyLocal(result)
        setCheckState({
          status: result.alreadyExists
            ? 'already-local'
            : isFullyLocal
              ? 'local-available'
              : 'available',
          message: isCollection
            ? result.alreadyExists
              ? t('cid.status.collectionAlreadyLocal', {
                  fileName: result.fileName,
                })
              : isFullyLocal
                ? t('cid.status.collectionLocalAvailable', {
                    fileName: result.fileName,
                  })
                : t('cid.status.collectionAvailable', {
                    fileName: result.fileName,
                  })
            : result.alreadyExists
              ? t('cid.status.alreadyLocal', { fileName: result.fileName })
              : isFullyLocal
                ? t('cid.status.localAvailable', { fileName: result.fileName })
                : t('cid.status.available', { fileName: result.fileName }),
        })
      } catch (err) {
        if (checkSeqRef.current !== seq) return
        const message = await getDownloadCheckErrorMessage(err)
        const errorPayload = normalizeDownloadErrorPayload(
          await getApiErrorPayload(err)
        )
        if (checkSeqRef.current !== seq) return
        setCheckState({
          status: 'error',
          message,
          errorCode: errorPayload.errorCode || errorPayload.code,
        })
        setCheckResult(null)
      }
    },
    [hasBackend, mostLink, t, userIdentity, validationMessage]
  )

  useEffect(() => {
    document.title = t('cid.meta.fileTitle', { fileName })
  }, [fileName, t])

  useEffect(() => {
    if (!downloadTasksHydrated || activeDownloadTask) return
    void runCheck(Boolean(latestDownloadOutcome))
  }, [
    activeDownloadTask,
    downloadTasksHydrated,
    latestDownloadOutcome,
    runCheck,
  ])

  useEffect(() => {
    if (hasBackend !== true) return
    let cancelled = false
    fileApi
      .getDataPath()
      .then(result => {
        if (!cancelled) setDownloadPath(result.dataPath)
      })
      .catch(() => {
        if (!cancelled) setDownloadPath('')
      })
    return () => {
      cancelled = true
    }
  }, [hasBackend])

  useEffect(() => {
    if (!activeDownloadTask) return
    setDownloadState({
      status: 'downloading',
      message:
        activeDownloadTask.status === 'downloading'
          ? t('cid.status.downloading')
          : t(`cid.tasks.status.${activeDownloadTask.status}`),
    })
    setCheckState(current =>
      current.status === 'already-local'
        ? current
        : { status: 'available', message: t('cid.status.downloading') }
    )
  }, [activeDownloadTask, t])

  useEffect(() => {
    if (
      !latestDownloadOutcome ||
      processedOutcomeRef.current === latestDownloadOutcome.taskId
    ) {
      return
    }
    processedOutcomeRef.current = latestDownloadOutcome.taskId
    const payload = latestDownloadOutcome.payload

    if (
      latestDownloadOutcome.status === 'completed' ||
      latestDownloadOutcome.status === 'partial'
    ) {
      const successCopy = getDownloadSuccessCopy(payload, fileName, t)
      const completedCollection =
        isCollectionResult || payload.kind === 'collection'
      const unavailablePathList = payload.unavailablePaths ?? []
      const downloadedPaths = new Set(payload.downloadedPaths)
      const unavailablePaths = new Set(unavailablePathList)
      const nextCollectionFiles = completedCollection
        ? collectionFiles.map(file => ({
            ...file,
            ...(downloadedPaths.has(file.path)
              ? { localAvailable: true, alreadyExists: true }
              : unavailablePaths.has(file.path)
                ? { localAvailable: false, alreadyExists: false }
                : {}),
          }))
        : collectionFiles
      const nextLocalCount = nextCollectionFiles.filter(
        file => file.localAvailable === true
      ).length
      const expectedCollectionFileCount =
        payload.fileCount ?? collectionFileCount
      const collectionFullyLocal = completedCollection
        ? nextCollectionFiles.length > 0
          ? nextCollectionFiles.every(isInLibrary)
          : payload.partial !== true &&
            (payload.downloadedFileCount ?? 0) >= expectedCollectionFileCount
        : false
      const fullyLocal = !completedCollection || collectionFullyLocal

      setDownloadState({
        status:
          completedCollection && payload.partial === true && !fullyLocal
            ? 'partial'
            : 'completed',
        message: successCopy.message,
      })
      setCheckResult(current =>
        current
          ? {
              ...current,
              alreadyExists: fullyLocal,
              localAvailable: fullyLocal,
              ...(completedCollection
                ? {
                    files: nextCollectionFiles,
                    localAvailableCount: nextLocalCount,
                    missingLocalCount: Math.max(
                      nextCollectionFiles.length - nextLocalCount,
                      0
                    ),
                  }
                : {}),
            }
          : current
      )

      if (fullyLocal) {
        setSelectedCollectionPaths([])
        setCheckState({
          status: 'already-local',
          message: completedCollection
            ? t('cid.status.collectionAlreadyLocal', { fileName })
            : t('cid.status.alreadyLocal', { fileName }),
        })
      } else if (payload.partial === true) {
        const retryPaths =
          unavailablePathList.length > 0
            ? unavailablePathList
            : nextCollectionFiles
                .filter(file => !isInLibrary(file))
                .map(file => file.path)
        setSelectedCollectionPaths(retryPaths)
      }
      return
    }

    if (latestDownloadOutcome.status === 'failed') {
      const errorCopy = getDownloadErrorCopy(
        payload,
        t('cid.status.downloadFailed', { error: t('cid.errorFallback') }),
        t
      )
      setDownloadState({
        status: 'error',
        message: errorCopy.message,
        errorCode: payload.errorCode || payload.code,
      })
      return
    }

    setDownloadState({
      status: 'cancelled',
      message: t('cid.status.cancelled'),
    })
  }, [
    collectionFileCount,
    collectionFiles,
    fileName,
    isCollectionResult,
    latestDownloadOutcome,
    t,
  ])

  const handleStartDownload = async () => {
    if (!userIdentity) {
      openLoginPage()
      return
    }

    if (hasBackend !== true) {
      openConnectPage()
      return
    }

    if (!canStartDownload || isDownloading) return

    if (latestDownloadOutcome) {
      dismissDownloadOutcome(latestDownloadOutcome.taskId)
      processedOutcomeRef.current = ''
    }

    setDownloadState({
      status: 'starting',
      message: isAddingLocalContent
        ? t('cid.status.addingToLibrary')
        : t('cid.status.startingDownload'),
    })

    try {
      const result = await fileApi.downloadFileInBackground(
        mostLink,
        isCollectionResult ? selectedCollectionPaths : undefined
      )
      if (
        isAddingLocalContent &&
        (!isCollectionResult ||
          result.alreadyExists === true ||
          Array.isArray(result.files))
      ) {
        const message = isCollectionResult
          ? t('cid.status.collectionAlreadyLocal', { fileName })
          : t('cid.status.alreadyLocal', { fileName })
        setCheckResult(current =>
          current ? { ...current, alreadyExists: true } : current
        )
        setCheckState({ status: 'already-local', message })
        setDownloadState({
          status: 'completed',
          message: t('cid.status.addedToLibrary', { fileName }),
        })
        addToast(t('cid.toast.addedToLibrary'), 'success')
        return
      }

      if (result.alreadyExists) {
        setCheckResult(current =>
          current
            ? { ...current, alreadyExists: true, localAvailable: true }
            : current
        )
        setCheckState({
          status: 'already-local',
          message: isCollectionResult
            ? t('cid.status.collectionAlreadyLocal', {
                fileName: result.fileName || fileName,
              })
            : t('cid.status.alreadyLocal', {
                fileName: result.fileName || fileName,
              }),
        })
        setSelectedCollectionPaths([])
        setDownloadState({
          status: 'completed',
          message: t('cid.status.alreadyLocal', {
            fileName: result.fileName || fileName,
          }),
        })
        addToast(t('cid.toast.alreadyLocal'), 'warning')
        return
      }

      if (result.taskId) {
        const now = Date.now()
        upsertDownloadTask({
          taskId: result.taskId,
          cid,
          fileName: result.fileName || fileName,
          kind: isCollectionResult ? 'collection' : 'file',
          status: 'starting',
          progress: 0,
          loadedBytes: 0,
          totalBytes: 0,
          completedFiles: 0,
          totalFiles: isCollectionResult ? selectedCollectionPaths.length : 0,
          startedAt: now,
          updatedAt: now,
        })
        setDownloadState({
          status: 'downloading',
          message: isAddingLocalContent
            ? t('cid.status.addingToLibrary')
            : t('cid.status.downloading'),
        })
        addToast(t('cid.toast.backgroundStarted'), 'info')
        void loadDownloadTasks()
          .then(tasks => {
            if (tasks.some(task => task.taskId === result.taskId)) return
            if (
              useAppStore
                .getState()
                .downloadTaskOutcomes.some(
                  outcome => outcome.taskId === result.taskId
                )
            ) {
              return
            }
            void runCheck()
          })
          .catch(() => {})
      }
    } catch (err) {
      const fallbackMessage = t('cid.status.downloadFailed', {
        error: t('cid.errorFallback'),
      })
      const apiErrorPayload = await getApiErrorPayload(err)
      const errorPayload = normalizeDownloadErrorPayload(apiErrorPayload)
      const errorCopy = getDownloadErrorCopy(
        errorPayload,
        await getApiErrorMessage(err, fallbackMessage),
        t
      )
      setDownloadState({
        status: 'error',
        message: errorCopy.message,
        errorCode: errorPayload.errorCode || errorPayload.code,
      })
      addToast(errorCopy.toast, 'error')
    }
  }

  const handleCancelDownload = async () => {
    if (!taskId) return
    const cancelledTaskId = taskId
    markDownloadTaskCancelling(cancelledTaskId)

    try {
      await fileApi.cancelDownload(cancelledTaskId)
    } catch (err) {
      await loadDownloadTasks().catch(() => {})
      addToast(
        await getApiErrorMessage(err, t('cid.toast.cancelFailed')),
        'error'
      )
    }
  }

  const handleCopyWebShareLink = async () => {
    try {
      await copyText(webShareLink)
    } catch {
      addToast(t('common.copyFailed'), 'error')
      return
    }
    setWebShareLinkCopied(true)
    window.setTimeout(() => setWebShareLinkCopied(false), 2000)
    addToast(t('common.copied'), 'success')
  }

  const handleDownloadQrCode = () => {
    const canvas = qrCanvasRef.current
    if (!canvas) return

    const anchor = document.createElement('a')
    anchor.href = canvas.toDataURL('image/png')
    anchor.download = getQrCodeFileName(cid)
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    addToast(t('cid.toast.qrDownloaded'), 'success')
  }

  const renderCidProcessAction = (stepKey: CidProcessStepKey) => {
    if (requiresClient) return null

    switch (stepKey) {
      case 'open':
        return (
          <button
            type="button"
            className={`btn btn-secondary ${webShareLinkCopied ? 'copied' : ''}`}
            aria-label={t('cid.copyWebShareLink')}
            title={t('cid.copyWebShareLink')}
            onClick={handleCopyWebShareLink}
          >
            {webShareLinkCopied ? <Check size={16} /> : <Copy size={16} />}
            <span>
              {webShareLinkCopied
                ? t('common.copied')
                : t('cid.copyLinkAction')}
            </span>
          </button>
        )
      case 'check':
        if (checkState.status === 'login-required') {
          return (
            <button className="btn btn-primary" onClick={openLoginPage}>
              <LogIn size={16} />
              <span>{t('cid.loginAction')}</span>
            </button>
          )
        }
        if (checkState.status === 'backend-missing') {
          return (
            <button className="btn btn-primary" onClick={openConnectPage}>
              <WifiOff size={16} />
              <span>{t('cid.connectAction')}</span>
            </button>
          )
        }
        return (
          <button
            className="btn btn-secondary"
            disabled={checkState.status === 'checking'}
            onClick={() => runCheck()}
          >
            <RefreshCw size={16} />
            <span>{t('cid.retryAction')}</span>
          </button>
        )
      case 'verify':
        return (
          <div className="cid-process-action-stack">
            <button
              className="btn btn-primary"
              disabled={!canStartDownload || isDownloading}
              onClick={handleStartDownload}
            >
              {isDownloading ? (
                <Loader2 className="cid-spin-icon" size={16} />
              ) : isPartialDownload ? (
                <RefreshCw size={16} />
              ) : checkState.status === 'already-local' ? (
                <Check size={16} />
              ) : isAddingLocalContent ? (
                <FolderInput size={16} />
              ) : (
                <Download size={16} />
              )}
              <span>
                {isDownloading
                  ? isAddingLocalContent
                    ? t('cid.addingToLibraryAction')
                    : t('cid.downloadingAction')
                  : isPartialDownload
                    ? t('cid.retryUnavailableAction')
                    : checkState.status === 'already-local'
                      ? t('cid.inLibraryAction')
                      : isAddingLocalContent
                        ? t('cid.addToLibraryAction')
                        : t('cid.startAction')}
              </span>
            </button>
            {activeDownloadTask && downloadState.status === 'downloading' && (
              <button
                className="btn btn-secondary"
                disabled={activeDownloadTask.status === 'cancelling'}
                onClick={handleCancelDownload}
              >
                <XCircle size={16} />
                <span>{t('cid.cancelAction')}</span>
              </button>
            )}
          </div>
        )
      case 'seed':
        return (
          <Link to="/file/" className="btn btn-secondary">
            <FolderOpen size={16} />
            <span>{t('cid.viewFileAction')}</span>
          </Link>
        )
    }
  }

  const statusIcon = getStatusIcon(checkState.status, downloadState.status)
  const statusClass = isPartialDownload ? 'partial' : checkState.status
  const statusLabel =
    requiresClient && checkState.status === 'backend-missing'
      ? t('cid.label.clientRequired')
      : getStatusLabel(checkState.status, t)
  const statusMessage =
    requiresClient && checkState.status === 'backend-missing'
      ? t('cid.status.clientRequired')
      : checkState.status === 'checking'
        ? t('cid.status.checking', {
            seconds: checkRemainingSeconds,
          })
        : checkState.message

  const renderCopyLinkButton = (className: string) => (
    <button
      type="button"
      className={className}
      onClick={handleCopyWebShareLink}
    >
      {webShareLinkCopied ? <Check size={16} /> : <Copy size={16} />}
      {webShareLinkCopied ? t('common.copied') : t('cid.copyLinkAction')}
    </button>
  )

  return (
    <div className="cid-layout">
      <MarketingHeader />
      <main className="cid-page">
        <section className="cid-shell">
          <div className="cid-heading">
            <span className="cid-kicker">{t('cid.transfer.kicker')}</span>
            <h1>{t('cid.transfer.title', { fileName })}</h1>
            <p>{t('cid.transfer.subtitle')}</p>
          </div>

          {requiresClient && (
            <section
              className="cid-receiver-start ui-glass-surface ui-glass-surface-elevated"
              aria-labelledby="cid-client-title"
            >
              {inChatApp ? (
                <>
                  <div className="cid-receiver-start-copy">
                    <h2 id="cid-client-title">
                      {t('cid.client.browser.title')}
                    </h2>
                    <p>{t('cid.client.browser.desc')}</p>
                  </div>
                  {renderCopyLinkButton('btn btn-primary cid-open-app')}
                </>
              ) : (
                <>
                  <h2 id="cid-client-title" className="sr-only">
                    {t('cid.client.title')}
                  </h2>
                  {!validationMessage && (
                    <a
                      href={mostLink}
                      className="btn btn-primary cid-open-app"
                      onClick={handleOpenInApp}
                    >
                      <ExternalLink size={18} />
                      {t('cid.client.openAction')}
                    </a>
                  )}
                  {showInstall ? (
                    <div className="cid-install" role="status">
                      <div className="cid-receiver-start-copy">
                        <h3>{t('cid.client.install.title')}</h3>
                        <p>{t('cid.client.install.desc')}</p>
                      </div>
                      <ReceiverDownloadOption />
                      {renderCopyLinkButton('btn btn-secondary btn-sm')}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="cid-show-install"
                      onClick={() => setShowInstall(true)}
                    >
                      {t('cid.client.install.show')}
                    </button>
                  )}
                  <p className="cid-receiver-note">{t('cid.client.desc')}</p>
                </>
              )}
            </section>
          )}

          <MoreInfo
            collapsed={requiresClient}
            label={t('cid.moreInfo')}
            action={
              <button
                type="button"
                className="btn btn-secondary cid-connect-remote-btn"
                onClick={openConnectPage}
              >
                <Server size={16} />
                {t('remote.title.connect')}
              </button>
            }
          >
            <div className="cid-workspace">
              <div className="cid-panel cid-main-panel ui-glass-surface ui-glass-surface-elevated">
                <ol
                  className={`cid-process-steps ${requiresClient ? 'is-preview' : ''}`}
                  aria-label={t('cid.transfer.title', { fileName })}
                >
                  {cidProcessSteps.map((step, index) => (
                    <li
                      key={step.key}
                      className={`cid-process-step ${index === cidProcessActiveIndex ? 'active' : ''}`}
                      aria-current={
                        index === cidProcessActiveIndex ? 'step' : undefined
                      }
                    >
                      <span className="cid-process-index">{index + 1}</span>
                      <strong>{step.title}</strong>
                      <span className="cid-process-desc">{step.desc}</span>
                      {!requiresClient && (
                        <div className="cid-process-action">
                          {renderCidProcessAction(step.key)}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>

                <div className="cid-status">
                  <span className={`cid-status-icon ${statusClass}`}>
                    {statusIcon}
                  </span>
                  <div>
                    <p className="cid-status-label">{statusLabel}</p>
                    <p className="cid-status-message">{statusMessage}</p>
                  </div>
                </div>

                {checkState.status === 'error' && (
                  <FeedbackLink
                    step="check failed"
                    errorCode={checkState.errorCode}
                  />
                )}

                <dl className="cid-details">
                  <div>
                    <dt>
                      <FileText size={16} />
                      {t('cid.fileNameLabel')}
                    </dt>
                    <dd>{fileName}</dd>
                  </div>
                  <div>
                    <dt>{t('cid.cidLabel')}</dt>
                    <dd className="cid-mono">{cid}</dd>
                  </div>
                  <div>
                    <dt>{t('cid.sizeLabel')}</dt>
                    <dd>
                      {fileSize ? formatBytes(fileSize) : t('cid.unknownSize')}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <HardDrive size={16} />
                      {t('cid.saveToLabel')}
                    </dt>
                    <dd>{displayDownloadPath}</dd>
                  </div>
                </dl>

                {isCollectionResult && (
                  <div className="cid-collection-summary">
                    <p>
                      {collectionMissingCount === 0
                        ? t('cid.collectionSummaryLocal', {
                            fileCount: collectionFileCount,
                          })
                        : t('cid.collectionSummary', {
                            fileCount: collectionFileCount,
                            localAvailableCount: collectionLocalCount,
                            missingLocalCount: collectionMissingCount,
                          })}
                    </p>
                  </div>
                )}

                {isCollectionResult && collectionFiles.length > 0 && (
                  <div className="cid-collection-files">
                    <h2>{t('cid.collectionSelectionTitle')}</h2>
                    <div className="cid-collection-toolbar">
                      <span aria-live="polite">
                        {t('cid.collectionSelected', {
                          count: selectedPathSet.size,
                          total: collectionFiles.length,
                          size: formatBytes(selectedSize),
                        })}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={
                          isDownloading ||
                          selectedPathSet.size === collectionFiles.length
                        }
                        onClick={() =>
                          setSelectedCollectionPaths(
                            collectionFiles.map(file => file.path)
                          )
                        }
                      >
                        {t('cid.collectionSelectAll')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isDownloading || selectedPathSet.size === 0}
                        onClick={() => setSelectedCollectionPaths([])}
                      >
                        {t('cid.collectionSelectNone')}
                      </button>
                    </div>
                    <div className="cid-collection-list">
                      {collectionFiles.map(file => {
                        const checked = selectedPathSet.has(file.path)
                        return (
                          <label
                            key={file.path}
                            className="cid-collection-item"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isDownloading}
                              onChange={() => {
                                setSelectedCollectionPaths(current =>
                                  checked
                                    ? current.filter(path => path !== file.path)
                                    : [...current, file.path]
                                )
                              }}
                            />
                            <span
                              className="cid-collection-name"
                              translate="no"
                            >
                              {file.path}
                            </span>
                            <span className="cid-collection-size">
                              {formatBytes(file.size)}
                            </span>
                            <span
                              className={`cid-collection-status ${
                                isInLibrary(file) ? 'is-local' : ''
                              }`}
                            >
                              {isInLibrary(file) && <Check size={14} />}
                              {isInLibrary(file)
                                ? t('cid.collectionChildLocal')
                                : t('cid.collectionChildDownloadCheck')}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}

                {downloadState.status !== 'idle' && (
                  <div className={`cid-download-state ${downloadState.status}`}>
                    <p>{downloadState.message}</p>
                    {(downloadState.status === 'starting' ||
                      downloadState.status === 'downloading') && (
                      <div className="cid-progress">
                        <progress
                          className="cid-progress-bar"
                          value={progress}
                          max={100}
                        />
                        <span>
                          {loadedBytes !== null && totalBytes !== null
                            ? `${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)}`
                            : collectionProgress
                              ? `${collectionProgress.completedFiles} / ${collectionProgress.totalFiles}`
                              : `${progress}%`}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {(downloadState.status === 'error' || isPartialDownload) && (
                  <FeedbackLink
                    step={
                      isPartialDownload ? 'download partial' : 'download failed'
                    }
                    errorCode={
                      isPartialDownload
                        ? 'PARTIAL_DOWNLOAD'
                        : downloadState.errorCode
                    }
                    size={fileSize ? formatBytes(fileSize) : undefined}
                  />
                )}
              </div>

              <aside
                className="cid-share-panel ui-glass-surface ui-glass-surface-elevated"
                aria-labelledby="cid-share-title"
              >
                <div className="cid-share-heading">
                  <div>
                    <h2 id="cid-share-title">{t('cid.share.title')}</h2>
                    <p>{t('cid.share.desc')}</p>
                  </div>
                </div>

                <div className="cid-web-link-box">
                  <span className="cid-share-label">
                    {t('cid.share.webLinkLabel')}
                  </span>
                  <div className="cid-web-link-row">
                    <code translate="no">{webShareLink}</code>
                    <button
                      type="button"
                      className={`btn btn-primary cid-copy-link-btn ${webShareLinkCopied ? 'copied' : ''}`}
                      aria-label={t('cid.copyWebShareLink')}
                      title={t('cid.copyWebShareLink')}
                      onClick={handleCopyWebShareLink}
                    >
                      {webShareLinkCopied ? (
                        <Check size={18} />
                      ) : (
                        <Copy size={18} />
                      )}
                      <span>
                        {webShareLinkCopied
                          ? t('common.copied')
                          : t('cid.copyWebShareLink')}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="cid-qr-block">
                  <div
                    className="cid-qr-frame"
                    aria-label={t('cid.qrLabel')}
                    role="img"
                  >
                    <QRCodeCanvas
                      ref={qrCanvasRef}
                      value={webShareLink}
                      size={176}
                      marginSize={2}
                      title={t('cid.qrLabel')}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleDownloadQrCode}
                  >
                    <QrCode size={16} />
                    {t('cid.downloadQrAction')}
                  </button>
                </div>
              </aside>
            </div>
          </MoreInfo>
        </section>
      </main>
    </div>
  )
}

function getCidProcessActiveIndex(
  checkStatus: CheckStatus,
  downloadStatus: DownloadStatus,
  isAddingLocalContent: boolean
) {
  if (downloadStatus === 'completed') return 3
  if (downloadStatus === 'partial') return 2
  if (downloadStatus === 'starting' || downloadStatus === 'downloading') {
    return 2
  }
  if (checkStatus === 'already-local') return 3
  if (isAddingLocalContent) return 2
  if (checkStatus === 'available') return 1
  return 0
}

function getStatusIcon(
  checkStatus: CheckStatus,
  downloadStatus: DownloadStatus
) {
  if (downloadStatus === 'completed') return <CheckCircle2 size={28} />
  if (downloadStatus === 'partial') return <AlertTriangle size={28} />
  if (downloadStatus === 'error' || checkStatus === 'error') {
    return <AlertTriangle size={28} />
  }
  if (
    checkStatus === 'checking' ||
    checkStatus === 'waiting-backend' ||
    downloadStatus === 'starting' ||
    downloadStatus === 'downloading'
  ) {
    return <Loader2 size={28} />
  }
  if (checkStatus === 'backend-missing') return <WifiOff size={28} />
  if (checkStatus === 'login-required') return <LogIn size={28} />
  return <CheckCircle2 size={28} />
}

function getStatusLabel(
  checkStatus: CheckStatus,
  t: ReturnType<typeof useI18n>['t']
) {
  switch (checkStatus) {
    case 'checking':
      return t('cid.label.checking')
    case 'available':
      return t('cid.label.available')
    case 'local-available':
      return t('cid.label.localAvailable')
    case 'already-local':
      return t('cid.label.alreadyLocal')
    case 'login-required':
      return t('cid.label.loginRequired')
    case 'backend-missing':
      return t('cid.label.backendMissing')
    case 'waiting-backend':
      return t('cid.label.waitingBackend')
    case 'error':
      return t('cid.label.error')
    default:
      return t('cid.label.idle')
  }
}
