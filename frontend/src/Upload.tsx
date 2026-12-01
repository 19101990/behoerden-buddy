import { useEffect, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { formatSize, MAX_UPLOAD_MB } from './format'
import { CloseIcon, FileIcon, UploadIcon } from './icons'

interface Props {
  file: File | null
  agreed: boolean
  loading: boolean
  onChoose: (file: File | null) => void
  onAgree: (agreed: boolean) => void
  onSubmit: () => void
}

export function Upload({ file, agreed, loading, onChoose, onAgree, onSubmit }: Props) {
  const [dragging, setDragging] = useState(false)

  // A file dropped beside the drop area would otherwise replace the page.
  useEffect(() => {
    const prevent = (event: Event) => event.preventDefault()
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    if (chosen) onChoose(chosen)
    // Allows choosing the same file again after removing it.
    event.target.value = ''
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    const dropped = event.dataTransfer.files[0]
    if (dropped && !loading) onChoose(dropped)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (file && agreed && !loading) onSubmit()
  }

  return (
    <form className="panel upload" onSubmit={submit}>
      <div
        className={dragging ? 'dropzone dragging' : 'dropzone'}
        onDragOver={() => setDragging(true)}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <input
          id="letter"
          className="visually-hidden"
          type="file"
          accept="application/pdf,.pdf"
          disabled={loading}
          onChange={choose}
        />
        {file ? (
          <div className="file">
            <span className="badge">
              <FileIcon />
            </span>
            <div className="file-name">
              <strong>{file.name}</strong>
              <span className="muted">{formatSize(file.size)}</span>
            </div>
            {!loading && (
              <button type="button" className="icon-button" onClick={() => onChoose(null)}>
                <CloseIcon />
                <span className="visually-hidden">Remove {file.name}</span>
              </button>
            )}
          </div>
        ) : (
          <label htmlFor="letter">
            <span className="badge">
              <UploadIcon />
            </span>
            <strong>Choose a letter</strong>
            <span className="muted">
              <span className="drop-hint">or drop it here. </span>PDF, up to {MAX_UPLOAD_MB} MB
            </span>
          </label>
        )}
      </div>

      <label className={file ? 'consent' : 'consent inactive'}>
        <input
          type="checkbox"
          checked={agreed}
          disabled={!file || loading}
          onChange={(event) => onAgree(event.target.checked)}
        />
        <span>
          This is a <strong>made-up test letter</strong>, and I agree to send its text to the AI service.
          Do not use real letters.
        </span>
      </label>

      <button type="submit" className="primary" disabled={!file || !agreed || loading}>
        Analyse letter
      </button>
    </form>
  )
}
