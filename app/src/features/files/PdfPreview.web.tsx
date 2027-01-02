import './filePreview.css'

export type PdfPreviewProps = {
  uri: string
  fileName: string
  onFailed: () => void
}

export function PdfPreview({ uri, fileName }: PdfPreviewProps) {
  return (
    <object
      aria-label={fileName}
      className="file-preview-document"
      data={uri}
      type="application/pdf"
    />
  )
}
