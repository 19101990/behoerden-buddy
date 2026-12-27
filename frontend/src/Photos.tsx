import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { checkPhotos, formatSize, MAX_PHOTO_MB, MAX_PHOTOS, PHOTO_TYPES } from './format'
import { CameraIcon, CloseIcon, UploadIcon, WarningIcon } from './icons'
import { preparePhoto } from './images'
import { findMarks, segment, type Mark } from './marks'
import type { OcrPage, OcrProgress } from './ocr'

export interface Photo {
  id: string
  file: File
  /** An object URL for showing the photo. Revoke it when the photo is removed. */
  url: string
}

/** Below this, the photo was probably blurred, dark or tilted. */
const LOW_CONFIDENCE = 70

const KIND_LABELS = { date: 'date', amount: 'amount', iban: 'IBAN' } as const

/** The text that is sent: every page in order. */
export function joinPages(pages: OcrPage[]): string {
  return pages
    .map((page) => page.text.trim())
    .filter(Boolean)
    .join('\n\n')
}

interface ChooseProps {
  photos: Photo[]
  loading: boolean
  onAdd: (files: File[]) => void
  onRemove: (id: string) => void
  onMove: (id: string, offset: -1 | 1) => void
  onRead: (pages: OcrPage[]) => void
  onError: (message: string) => void
}

/** Choose photos, put them in order, and read their text on this device. */
export function PhotoInput({ photos, loading, onAdd, onRemove, onMove, onRead, onError }: ChooseProps) {
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState<OcrProgress | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  function choose(event: ChangeEvent<HTMLInputElement>) {
    onAdd([...(event.target.files ?? [])])
    event.target.value = ''
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (!loading && !reading) onAdd([...event.dataTransfer.files])
  }

  async function read() {
    const controller = new AbortController()
    request.current = controller
    setReading({ page: 0, progress: 0 })
    try {
      // Loaded only when needed, as most visits do not read photos.
      const { recognise } = await import('./ocr')
      const prepared = []
      for (const photo of photos) prepared.push(await preparePhoto(photo.file))
      const pages = await recognise(prepared, controller.signal, setReading)
      if (pages.every((page) => !page.text)) {
        onError('No text was found in the photos. Take them again in good light, straight from above.')
      } else {
        onRead(pages)
      }
    } catch {
      if (!controller.signal.aborted) {
        onError('The photos could not be read. Check that they open on this device, and try again.')
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setReading(null)
      }
    }
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setReading(null)
  }

  const busy = loading || reading !== null

  return (
    <div className="photos">
      {photos.length > 0 && (
        <ol className="photo-list">
          {photos.map((photo, index) => (
            <li key={photo.id} className="photo-item">
              <img src={photo.url} alt="" />
              <div className="file-name">
                <strong>Page {index + 1}</strong>
                <span className="muted small">
                  {photo.file.name}, {formatSize(photo.file.size)}
                </span>
              </div>
              {!busy && (
                <div className="photo-actions">
                  <button
                    type="button"
                    className="icon-button"
                    disabled={index === 0}
                    onClick={() => onMove(photo.id, -1)}
                  >
                    <span aria-hidden="true">↑</span>
                    <span className="visually-hidden">Move page {index + 1} up</span>
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={index === photos.length - 1}
                    onClick={() => onMove(photo.id, 1)}
                  >
                    <span aria-hidden="true">↓</span>
                    <span className="visually-hidden">Move page {index + 1} down</span>
                  </button>
                  <button type="button" className="icon-button" onClick={() => onRemove(photo.id)}>
                    <CloseIcon />
                    <span className="visually-hidden">Remove page {index + 1}</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {photos.length < MAX_PHOTOS && !busy && (
        <>
          {/* Opens the back camera on a phone. It is hidden where there is no touch
              screen, because there it would only open a second file picker. */}
          <div className="camera">
            <input
              id="camera"
              className="visually-hidden"
              type="file"
              accept={PHOTO_TYPES.join(',')}
              capture="environment"
              onChange={choose}
            />
            <label htmlFor="camera" className="primary">
              <CameraIcon />
              Take photo of page {photos.length + 1}
            </label>
            <span className="muted small">
              Hold the phone straight above the page, in good light.
            </span>
          </div>

          <div
            className={dragging ? 'dropzone dragging' : 'dropzone'}
            onDragOver={() => setDragging(true)}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
          >
            <input
              id="photos"
              className="visually-hidden"
              type="file"
              accept={PHOTO_TYPES.join(',')}
              multiple
              onChange={choose}
            />
            <label htmlFor="photos" className={photos.length > 0 ? 'compact' : undefined}>
              <span className="badge">
                <UploadIcon />
              </span>
              <strong>{photos.length > 0 ? 'Add more pages' : 'Choose photos of the letter'}</strong>
              <span className="muted">
                One photo per page, in order. JPEG, PNG or WebP, up to {MAX_PHOTO_MB} MB each
              </span>
            </label>
          </div>
        </>
      )}

      <p className="muted small">
        The text is read on this device. The photos are never uploaded. You check the text before
        anything is sent.
      </p>

      {reading ? (
        <div className="reading" role="status">
          <div className="reading-text">
            <strong>
              Reading page {Math.min(reading.page + 1, photos.length)} of {photos.length}
            </strong>
            <progress max={1} value={reading.progress} aria-label="Reading the photos" />
          </div>
          <button type="button" className="secondary" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="primary"
          disabled={photos.length === 0 || busy}
          onClick={read}
        >
          Read text
        </button>
      )}
    </div>
  )
}

/** Shows the marked dates, amounts and IBANs behind an editable text. */
function PageEditor({
  id,
  text,
  label,
  disabled,
  onChange,
}: {
  id: string
  text: string
  label: string
  disabled: boolean
  onChange: (text: string) => void
}) {
  const marks = findMarks(text)
  const problems = marks.filter((mark): mark is Mark & { problem: string } => mark.problem !== null)
  const counts = (['date', 'amount', 'iban'] as const)
    .map((kind) => [kind, marks.filter((mark) => mark.kind === kind).length] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${KIND_LABELS[kind]}${count === 1 ? '' : 's'}`)

  return (
    <div className="page-editor">
      <div className="page-text">
        <div className="backdrop" aria-hidden="true">
          {segment(text, marks).map((part, index) =>
            part.mark ? (
              <mark
                key={index}
                className={part.mark.problem ? `${part.mark.kind} problem` : part.mark.kind}
              >
                {part.text}
              </mark>
            ) : (
              part.text
            ),
          )}
          {/* Keeps the height right when the text ends with a line break. */}
          {'\n '}
        </div>
        <textarea
          id={id}
          lang="de"
          value={text}
          spellCheck={false}
          aria-label={label}
          aria-describedby={`${id}-marks`}
          readOnly={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div id={`${id}-marks`} className="small">
        {counts.length > 0 ? (
          <p className="muted">Marked: {counts.join(', ')}. Compare each one with the photo.</p>
        ) : (
          <p className="muted">No dates, amounts or IBANs were found on this page.</p>
        )}
        {problems.length > 0 && (
          <ul className="mark-problems">
            {problems.map((mark) => (
              <li key={mark.start}>
                <WarningIcon />
                <span>
                  <strong lang="de">{text.slice(mark.start, mark.end)}</strong>: {mark.problem} It was
                  probably misread.
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

interface ReviewProps {
  photos: Photo[]
  pages: OcrPage[]
  loading: boolean
  onChange: (index: number, text: string) => void
  onBack: () => void
}

/** The recognised text next to each photo, for the user to check and correct. */
export function PhotoReview({ photos, pages, loading, onChange, onBack }: ReviewProps) {
  return (
    <div className="review">
      <div className="review-head">
        <div>
          <h2>Check the text</h2>
          <p className="muted">
            Text recognition can misread digits. Compare the <mark className="date">marked</mark>{' '}
            dates, amounts and IBANs with each photo, and correct the text where needed.
          </p>
        </div>
        {!loading && (
          <button type="button" className="secondary" onClick={onBack}>
            Change photos
          </button>
        )}
      </div>

      {photos.map((photo, index) => {
        const page = pages[index]
        if (!page) return null
        const id = `page-${index + 1}`
        return (
          <section key={photo.id} className="review-page" aria-labelledby={`${id}-title`}>
            <figure>
              <a href={photo.url} target="_blank" rel="noreferrer">
                <img
                  src={photo.url}
                  alt={`Photo of page ${index + 1}`}
                  className={page.upsideDown ? 'upside-down' : undefined}
                />
              </a>
              <figcaption className="muted small">
                {page.upsideDown && 'This page was upside down, so it was turned round. '}
                Open the photo to zoom in.
              </figcaption>
            </figure>
            <div className="review-text">
              <h3 id={`${id}-title`}>Page {index + 1}</h3>
              {!page.text ? (
                <p className="notice warning">
                  <WarningIcon />
                  <span>No text was found on this photo. Type it in, or take the photo again.</span>
                </p>
              ) : (
                page.confidence < LOW_CONFIDENCE && (
                  <p className="notice warning">
                    <WarningIcon />
                    <span>This photo was hard to read. Check the whole page carefully.</span>
                  </p>
                )
              )}
              <PageEditor
                id={id}
                text={page.text}
                label={`Text of page ${index + 1}`}
                disabled={loading}
                onChange={(text) => onChange(index, text)}
              />
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** Makes the files into photos, or explains why they cannot be added. */
export function makePhotos(files: File[], alreadyAdded: number): Photo[] | string {
  const problem = checkPhotos(files, alreadyAdded)
  if (problem) return problem
  return files.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))
}
