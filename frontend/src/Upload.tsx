import {
  useEffect,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  checkText,
  countCharacters,
  formatSize,
  MAX_CHARACTERS,
  MAX_PHOTOS,
  MAX_UPLOAD_MB,
} from './format'
import { CloseIcon, FileIcon, UploadIcon, WarningIcon } from './icons'

export type Mode = 'pdf' | 'photos' | 'text'

interface Props {
  mode: Mode
  agreed: boolean
  /** Whether personal details are hidden from the AI. */
  hide: boolean
  loading: boolean
  /** Whether there is a letter that can be sent. */
  ready: boolean
  /** Whether to show the consent and the send button. */
  sendable: boolean
  /** Another confirmation, shown before the consent. */
  confirmation?: ReactNode
  onMode: (mode: Mode) => void
  onAgree: (agreed: boolean) => void
  onHide: (hide: boolean) => void
  onSubmit: () => void
  /** How the letter is added in this mode. */
  children: ReactNode
}

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'pdf', label: 'PDF file' },
  { mode: 'photos', label: 'Photos' },
  { mode: 'text', label: 'Paste text' },
]

export function Upload(props: Props) {
  const { mode, agreed, hide, loading, ready, sendable, confirmation } = props
  const { onMode, onAgree, onHide, onSubmit } = props

  // A file dropped beside a drop area would otherwise replace the page.
  useEffect(() => {
    const prevent = (event: Event) => event.preventDefault()
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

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

      {props.children}

      {sendable && (
        <>
          {confirmation}
          <label className="consent">
            <input
              type="checkbox"
              checked={hide}
              disabled={loading}
              aria-describedby="hide-note"
              onChange={(event) => onHide(event.target.checked)}
            />
            <span>
              Hide names, addresses, IBANs and tax numbers from the AI
              <span id="hide-note" className="muted small hide-note">
                Our server replaces them before the text goes to the AI. A name is only found after
                “Frau” or “Herr”.
              </span>
            </span>
          </label>
          <label className={ready ? 'consent' : 'consent inactive'}>
            <input
              type="checkbox"
              checked={agreed}
              disabled={!ready || loading}
              onChange={(event) => onAgree(event.target.checked)}
            />
            <span>
              This is a <strong>made-up test letter</strong>, and I agree to send its text to the AI
              service. Do not use real letters.
            </span>
          </label>

          <button type="submit" className="primary" disabled={!ready || !agreed || loading}>
            Analyse letter
          </button>
        </>
      )}
    </form>
  )
}

export function FileInput({
  file,
  loading,
  onChoose,
}: {
  file: File | null
  loading: boolean
  onChoose: (file: File | null) => void
}) {
  const [dragging, setDragging] = useState(false)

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

/** What the browser found out about the chosen PDF. */
export type ScanState =
  | { status: 'checking' }
  | { status: 'scan'; pageCount: number }
  | { status: 'preparing' }
  | null

/** Offers to read a PDF without text on this device, like photos. */
export function ScanNotice({
  scan,
  onRead,
}: {
  scan: Exclude<ScanState, null>
  onRead: () => void
}) {
  if (scan.status === 'checking') {
    return (
      <p className="muted small" role="status">
        Checking the PDF…
      </p>
    )
  }

  const tooLong = scan.status === 'scan' && scan.pageCount > MAX_PHOTOS
  return (
    <div className="notice warning scan" role="status">
      <WarningIcon />
      <div>
        <p>
          <strong>This PDF has no text. It is probably a scan.</strong>
        </p>
        {tooLong ? (
          <p>
            Scans can be read with up to {MAX_PHOTOS} pages. This one has{' '}
            {scan.status === 'scan' && scan.pageCount}.
          </p>
        ) : (
          <>
            <p>Its pages can be read on this device, like photos. The scan is never uploaded.</p>
            <button
              type="button"
              className="secondary"
              disabled={scan.status === 'preparing'}
              onClick={onRead}
            >
              {scan.status === 'preparing' ? 'Preparing the pages…' : 'Read it on this device'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export function TextInput({
  text,
  loading,
  onText,
  onAgree,
}: {
  text: string
  loading: boolean
  onText: (text: string) => void
  onAgree: (agreed: boolean) => void
}) {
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
