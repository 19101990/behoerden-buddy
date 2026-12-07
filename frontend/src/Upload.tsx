import { useEffect, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { checkText, countCharacters, formatSize, MAX_CHARACTERS, MAX_UPLOAD_MB } from './format'
import { CloseIcon, FileIcon, UploadIcon } from './icons'

export type Mode = 'pdf' | 'text'

interface Props {
  mode: Mode
  file: File | null
  text: string
  agreed: boolean
  loading: boolean
  onMode: (mode: Mode) => void
  onChoose: (file: File | null) => void
  onText: (text: string) => void
  onAgree: (agreed: boolean) => void
  onSubmit: () => void
}

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'pdf', label: 'PDF file' },
  { mode: 'text', label: 'Paste text' },
]

export function Upload(props: Props) {
  const { mode, file, text, agreed, loading, onMode, onAgree, onSubmit } = props
  const ready = mode === 'pdf' ? file !== null : checkText(text) === null

  function submit(event: FormEvent) {
    event.preventDefault()
    if (ready && agreed && !loading) onSubmit()
  }

  return (
    <form className="panel upload" onSubmit={submit}>
      <div className="modes" role="group" aria-label="How to add the letter">
        {MODES.map((option) => (
          <button
            key={option.mode}
            type="button"
            aria-pressed={mode === option.mode}
            disabled={loading}
            onClick={() => onMode(option.mode)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {mode === 'pdf' ? <FileInput {...props} /> : <TextInput {...props} />}

      <label className={ready ? 'consent' : 'consent inactive'}>
        <input
          type="checkbox"
          checked={agreed}
          disabled={!ready || loading}
          onChange={(event) => onAgree(event.target.checked)}
        />
        <span>
          This is a <strong>made-up test letter</strong>, and I agree to send its text to the AI service.
          Do not use real letters.
        </span>
      </label>

      <button type="submit" className="primary" disabled={!ready || !agreed || loading}>
        Analyse letter
      </button>
    </form>
  )
}

function FileInput({ file, loading, onChoose }: Props) {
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

  return (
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
  )
}

function TextInput({ text, loading, onText, onAgree }: Props) {
  const characters = countCharacters(text)
  const tooLong = characters > MAX_CHARACTERS

  return (
    <div className="text-input">
      <label htmlFor="letter-text">
        <strong>Text of the letter</strong>
      </label>
      <textarea
        id="letter-text"
        value={text}
        rows={10}
        spellCheck={false}
        placeholder="Paste the whole letter here, including the date and the sender."
        aria-describedby="letter-text-count"
        aria-invalid={tooLong}
        readOnly={loading}
        onChange={(event) => onText(event.target.value)}
        // Pasting usually means a new letter, which is a new decision to send it.
        onPaste={() => onAgree(false)}
      />
      <p id="letter-text-count" className={tooLong ? 'small count error' : 'small count muted'}>
        {tooLong
          ? checkText(text)
          : `${characters.toLocaleString('en-GB')} of ${MAX_CHARACTERS.toLocaleString('en-GB')} characters`}
      </p>
    </div>
  )
}
