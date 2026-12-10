import { Fragment, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Loader } from 'lucide-react'
import { useI18n } from '~/lib/i18n'
import { getApiRequestHeaders } from '~server/src/utils/api'

interface DocxPreviewProps {
  cid: string
  fileName: string
  isBackendReady: boolean
  getFileDownloadUrl: (cid: string) => string
}

type DocxPreviewState =
  | { status: 'loading' }
  | { status: 'ready'; content: ReactNode }
  | { status: 'failed' | 'limit' }

export default function DocxPreview({
  cid,
  fileName,
  isBackendReady,
  getFileDownloadUrl,
}: DocxPreviewProps) {
  const { t } = useI18n()
  const [preview, setPreview] = useState<DocxPreviewState>({
    status: 'loading',
  })

  useEffect(() => {
    if (!isBackendReady) {
      setPreview({ status: 'failed' })
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    const imageUrls = new Map<Blob, string>()
    setPreview({ status: 'loading' })

    async function load() {
      const {
        readDocxPreview,
        DocxPreviewLimitError,
        isWordElement,
        getEmbeddedImageId,
      } = await import('../lib/docxPreview.js')
      try {
        signal.throwIfAborted()
        const headers = await getApiRequestHeaders(
          'GET',
          `/api/files/${cid}/download`
        )
        const response = await fetch(getFileDownloadUrl(cid), {
          headers,
          signal,
        })
        if (!response.ok) throw new Error('DOCX request failed')
        const { body, images } = await readDocxPreview(response, signal)
        signal.throwIfAborted()

        function renderChildren(element: Element, depth: number) {
          if (depth > 64) throw new DocxPreviewLimitError()
          return Array.from(element.children, (child, index) =>
            renderElement(child, index, depth + 1)
          )
        }

        function renderElement(
          element: Element,
          key: number,
          depth: number
        ): ReactNode {
          if (!isWordElement(element)) return null
          const children = () => renderChildren(element, depth)
          switch (element.localName) {
            case 'p':
              return <p key={key}>{children()}</p>
            case 'tbl':
              return (
                <table key={key}>
                  <tbody>{children()}</tbody>
                </table>
              )
            case 'tr':
              return <tr key={key}>{children()}</tr>
            case 'tc': {
              const properties = Array.from(element.children).find(child =>
                isWordElement(child, 'tcPr')
              )
              const span = Array.from(properties?.children ?? []).find(child =>
                isWordElement(child, 'gridSpan')
              )
              const columns = Number(
                span?.getAttributeNS(element.namespaceURI, 'val')
              )
              return (
                <td
                  key={key}
                  colSpan={
                    columns > 1 && columns <= 64 && Number.isInteger(columns)
                      ? columns
                      : undefined
                  }
                >
                  {children()}
                </td>
              )
            }
            case 'r': {
              const properties = Array.from(element.children).find(child =>
                isWordElement(child, 'rPr')
              )
              const content = children()
              const hasFormat = (name: string) =>
                Array.from(properties?.children ?? []).some(child => {
                  if (!isWordElement(child, name)) return false
                  const value = child.getAttributeNS(child.namespaceURI, 'val')
                  return value !== '0' && value !== 'false' && value !== 'off'
                })
              const italic = hasFormat('i') ? <em>{content}</em> : content
              return hasFormat('b') ? (
                <strong key={key}>{italic}</strong>
              ) : (
                <span key={key}>{italic}</span>
              )
            }
            case 't':
              return <span key={key}>{element.textContent}</span>
            case 'tab':
              return <span key={key}>{'\t'}</span>
            case 'br':
            case 'cr':
              return <br key={key} />
            case 'hyperlink':
            case 'sdt':
            case 'sdtContent':
            case 'ins':
              return <Fragment key={key}>{children()}</Fragment>
            case 'drawing': {
              const embedded = element.getElementsByTagNameNS('*', 'blip')[0]
              const blob = embedded && images.get(getEmbeddedImageId(embedded))
              if (!blob) return null
              const url = imageUrls.get(blob) || URL.createObjectURL(blob)
              imageUrls.set(blob, url)
              return <img key={key} src={url} alt="" />
            }
            default:
              return null
          }
        }

        const content = renderChildren(body, 0)
        setPreview({ status: 'ready', content })
      } catch (error) {
        if (!signal.aborted) {
          setPreview({
            status: error instanceof DocxPreviewLimitError ? 'limit' : 'failed',
          })
        }
      }
    }

    void load().catch(() => {
      if (!signal.aborted) setPreview({ status: 'failed' })
    })
    return () => {
      controller.abort()
      for (const url of imageUrls.values()) URL.revokeObjectURL(url)
    }
  }, [cid, getFileDownloadUrl, isBackendReady])

  return (
    <div className="preview-text-container">
      <div className="preview-text-header">
        <span translate="no">{fileName.split(/[\\/]/).pop()}</span>
      </div>
      {preview.status === 'ready' ? (
        <div className="preview-docx">{preview.content}</div>
      ) : (
        <div className="preview-text-loading" role="status">
          {preview.status === 'loading' && (
            <Loader size={24} className="preview-text-spinner" />
          )}
          {t(
            preview.status === 'loading'
              ? 'preview.docxLoading'
              : preview.status === 'limit'
                ? 'preview.docxTooLarge'
                : 'preview.docxFailed'
          )}
        </div>
      )}
    </div>
  )
}
