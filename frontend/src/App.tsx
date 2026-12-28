import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { analyzeLetter, ApiError, translateLetter } from './api'
import { checkFile, checkText } from './format'
import { FileIcon, Logo, WarningIcon } from './icons'
import type { OcrPage } from './ocr'
import { joinPages, makePhotos, PhotoInput, PhotoReview, type Photo } from './Photos'
import { Results } from './Results'
import { makeSamplePdf } from './sampleLetter'
import { samplePath, SAMPLES, type Sample } from './samples'
import { receiveShared, sortShared } from './share'
import type { Analysis, TranslatedPassage } from './types'
import { applyUpdate, isUpdateReady, subscribeToUpdates } from './updates'
import { FileInput, ScanNotice, TextInput, Upload, type Mode, type ScanState } from './Upload'

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  // hidden: whether personal details were to be hidden from the AI.
  | { status: 'done'; analysis: Analysis; from: Mode; hidden: boolean }

function Loading({ onCancel }: { onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="panel loading">
      <div className="scanner" aria-hidden="true">
        <FileIcon />
      </div>
      <div className="loading-text">
        <p role="status">
          <strong>Reading your letter</strong>
          <br />
          This can take up to a minute.
        </p>
        <p className="muted timer" aria-hidden="true">
          {seconds} s
        </p>
      </div>
      <button type="button" className="secondary" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}

/** What happens to a letter, for visitors of the public demo. */
function DemoNotice() {
  const [open, setOpen] = useState(false)
  return (
    <div className="notice warning demo" role="note">
      <WarningIcon />
      <div className="demo-text">
        <p>
          <strong>This is a demo. Use made-up letters only, never real ones.</strong>{' '}
          <button
            type="button"
            className="text-button"
            aria-expanded={open}
            aria-controls="demo-more"
            onClick={() => setOpen(!open)}
          >
            {open ? 'Less' : 'More'}
          </button>
        </p>
        <p id="demo-more" hidden={!open}>
          The text of the letter is sent to an external AI service to be analysed. Photos and
          scanned PDFs are read on your device, and only their text is sent. Names, addresses,
          IBANs and tax numbers are hidden from the AI unless you turn that off, but hiding can
          miss some. Behörden Buddy does not store letters.
        </p>
      </div>
    </div>
  )
}

function UpdateNotice() {
  const ready = useSyncExternalStore(subscribeToUpdates, isUpdateReady)
  if (!ready) return null
  return (
    <div className="update" role="status">
      <p>
        <strong>A new version is available.</strong> Reloading clears the current letter.
      </p>
      <button type="button" className="secondary" onClick={applyUpdate}>
        Reload
      </button>
    </div>
  )
}

/** A link that opens a file made on this device, such as a sample letter. */
function FileLink({ file, children }: { file: File; children: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const created = URL.createObjectURL(file)
    setUrl(created)
    return () => URL.revokeObjectURL(created)
  }, [file])
  if (!url) return null
  return (
    <a href={url} target="_blank" rel="noopener">
      {children}
    </a>
  )
}

function SamplePicker({ onTry }: { onTry: (sample: Sample) => void }) {
  return (
    <section className="samples" aria-labelledby="samples-title">
      <h2 id="samples-title" className="small">
        No letter at hand? Try a made-up one:
      </h2>
      <ul>
        {SAMPLES.map((sample) => (
          <li key={sample.id}>
            <button type="button" className="secondary sample" onClick={() => onTry(sample)}>
              <strong>{sample.label}</strong>
              <span className="muted small">{sample.shows}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function App() {
  const [mode, setMode] = useState<Mode>('pdf')
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  // The recognised text of each photo, or null until the photos are read.
  const [pages, setPages] = useState<OcrPage[] | null>(null)
  const [compared, setCompared] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [hide, setHide] = useState(true)
  // The letter in English: undefined while it is being translated, null if it
  // could not be.
  const [translation, setTranslation] = useState<TranslatedPassage[] | null | undefined>()
  const [state, setState] = useState<State>({ status: 'idle' })
  const [scan, setScan] = useState<ScanState>(null)
  // The sample letter in `file`, if it is one.
  const [sample, setSample] = useState<Sample | null>(null)
  // The PDF whose check is still current, so that a late answer is ignored.
  const checkedFile = useRef<File | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  // Files shared to the installed app from another app.
  useEffect(() => {
    void receiveShared().then((files) => {
      const shared = sortShared(files)
      if (!shared) return
      if (shared.kind === 'problem') {
        setState({ status: 'error', message: shared.message })
      } else if (shared.kind === 'pdf') {
        setMode('pdf')
        chooseFile(shared.file)
      } else {
        setMode('photos')
        // The page has just opened, so there are no photos yet.
        const added = makePhotos(shared.files, 0)
        if (typeof added === 'string') setState({ status: 'error', message: added })
        else changePhotos(added)
      }
    })
  }, [])

  function cancel() {
    request.current?.abort()
    setState({ status: 'idle' })
  }

  function chooseMode(chosen: Mode) {
    if (chosen === mode) return
    request.current?.abort()
    setMode(chosen)
    // Every letter is a separate decision to send it to the AI service.
    setAgreed(false)
    setState({ status: 'idle' })
  }

  function chooseFile(chosen: File | null) {
    request.current?.abort()
    const problem = chosen && checkFile(chosen)
    const accepted = problem ? null : chosen
    setFile(accepted)
    setSample(null)
    checkedFile.current = accepted
    setScan(accepted ? { status: 'checking' } : null)
    if (accepted) void checkScan(accepted)
    setAgreed(false)
    setState(problem ? { status: 'error', message: problem } : { status: 'idle' })
  }

  /** Finds out on this device whether the PDF is a scan without text. */
  async function checkScan(pdf: File) {
    let found: ScanState = null
    try {
      const { inspectPdf } = await import('./scan')
      const info = await inspectPdf(pdf)
      if (info && info.pageCount > 0 && info.pagesWithText === 0) {
        found = { status: 'scan', pageCount: info.pageCount }
      }
    } catch {
      // Without the check, the PDF is sent as usual and the backend reports a scan.
    }
    if (checkedFile.current === pdf) setScan(found)
  }

  /** Turns the pages of a scan into photos, which are read on this device. */
  async function readScan() {
    if (!file || scan?.status !== 'scan') return
    const pdf = file
    setScan({ status: 'preparing' })
    try {
      const { renderPages } = await import('./scan')
      const images = await renderPages(pdf)
      if (checkedFile.current !== pdf) return
      const added = makePhotos(images, 0)
      if (typeof added === 'string') throw new Error(added)
      for (const photo of photos) URL.revokeObjectURL(photo.url)
      setFile(null)
      setScan(null)
      checkedFile.current = null
      setMode('photos')
      changePhotos(added)
    } catch {
      if (checkedFile.current !== pdf) return
      setScan(scan)
      setState({ status: 'error', message: 'The pages of this PDF could not be prepared.' })
    }
  }

  function changeText(changed: string) {
    setText(changed)
    if (!changed.trim()) setAgreed(false)
    if (state.status === 'error') setState({ status: 'idle' })
  }

  /** Any change to the photos means their text must be read and checked again. */
  function changePhotos(changed: Photo[]) {
    setPhotos(changed)
    setPages(null)
    setCompared(false)
    setAgreed(false)
    setState({ status: 'idle' })
  }

  function addPhotos(files: File[]) {
    const added = makePhotos(files, photos.length)
    if (typeof added === 'string') setState({ status: 'error', message: added })
    else changePhotos([...photos, ...added])
  }

  function removePhoto(id: string) {
    const photo = photos.find((item) => item.id === id)
    if (photo) URL.revokeObjectURL(photo.url)
    changePhotos(photos.filter((item) => item.id !== id))
  }

  function movePhoto(id: string, offset: -1 | 1) {
    const index = photos.findIndex((item) => item.id === id)
    const moved = [...photos]
    const [photo] = moved.splice(index, 1)
    if (!photo) return
    moved.splice(index + offset, 0, photo)
    changePhotos(moved)
  }

  function readPhotos(read: OcrPage[]) {
    setPages(read)
    setCompared(false)
    setAgreed(false)
    setState({ status: 'idle' })
  }

  function changePage(index: number, changed: string) {
    setPages((current) =>
      current && current.map((page, i) => (i === index ? { ...page, text: changed } : page)),
    )
  }

  function startAgain() {
    chooseFile(null)
    setText('')
    for (const photo of photos) URL.revokeObjectURL(photo.url)
    changePhotos([])
  }

  /** The logo starts again too, unless it is opened in a new tab. */
  function goHome(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    startAgain()
    window.scrollTo(0, 0)
  }

  /** Loads a sample letter as if it had been chosen, and analyses it right away. */
  async function trySample(chosen: Sample) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState({ status: 'loading' })
    let pdf: File
    try {
      const response = await fetch(samplePath(chosen), { signal: controller.signal })
      if (!response.ok) throw new Error(`Sample not found: ${response.status}`)
      // Dated shortly before today, so that its deadlines have not passed.
      const bytes = makeSamplePdf(await response.text(), new Date())
      pdf = new File([bytes], `${chosen.id}.pdf`, { type: 'application/pdf' })
    } catch {
      if (controller.signal.aborted) return
      setState({ status: 'error', message: 'The sample letter could not be loaded.' })
      return
    }
    if (controller.signal.aborted) return
    setMode('pdf')
    setFile(pdf)
    setSample(chosen)
    setScan(null)
    checkedFile.current = pdf
    // Choosing a made-up sample to analyse is the agreement to send it.
    setAgreed(true)
    await analyse(pdf, 'pdf')
  }

  async function analyse(letter: File | string, from: Mode = mode) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState({ status: 'loading' })
    setTranslation(undefined)
    const options = { hidePersonalData: hide }
    // At the same time, so that the results do not wait for the translation.
    void translateLetter(letter, controller.signal, options).then((passages) => {
      if (!controller.signal.aborted) setTranslation(passages)
    })
    try {
      const analysis = await analyzeLetter(letter, controller.signal, options)
      if (!controller.signal.aborted) setState({ status: 'done', analysis, from, hidden: hide })
    } catch (error) {
      if (controller.signal.aborted) return
      const message =
        error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
      setState({ status: 'error', message })
      // Without results, the translation is not needed.
      controller.abort()
    }
  }

  function submit() {
    if (mode === 'pdf' && file) analyse(file)
    if (mode === 'text') analyse(text)
    if (mode === 'photos' && pages) analyse(joinPages(pages))
  }

  const loading = state.status === 'loading'
  const reviewing = mode === 'photos' && pages !== null
  const photoText = pages ? joinPages(pages) : ''
  const ready =
    mode === 'pdf'
      ? // A scan is read on this device instead, and the check takes a moment.
        file !== null && scan === null
      : mode === 'text'
        ? checkText(text) === null
        : reviewing && compared && checkText(photoText) === null

  let input
  if (mode === 'pdf') {
    input = (
      <>
        <FileInput file={file} loading={loading} onChoose={chooseFile} />
        {scan && <ScanNotice scan={scan} onRead={readScan} />}
      </>
    )
  } else if (mode === 'text') {
    input = <TextInput text={text} loading={loading} onText={changeText} onAgree={setAgreed} />
  } else if (pages) {
    input = (
      <PhotoReview
        photos={photos}
        pages={pages}
        loading={loading}
        onChange={changePage}
        onBack={() => changePhotos(photos)}
      />
    )
  } else {
    input = (
      <PhotoInput
        photos={photos}
        loading={loading}
        onAdd={addPhotos}
        onRemove={removePhoto}
        onMove={movePhoto}
        onRead={readPhotos}
        onError={(message) => setState({ status: 'error', message })}
      />
    )
  }

  const textProblem = reviewing ? checkText(photoText) : null
  const confirmation = reviewing && (
    <>
      {textProblem && (
        <p className="notice warning">
          <WarningIcon />
          <span>{textProblem}</span>
        </p>
      )}
      <label className="consent">
        <input
          type="checkbox"
          checked={compared}
          disabled={loading}
          onChange={(event) => {
            setCompared(event.target.checked)
            if (!event.target.checked) setAgreed(false)
          }}
        />
        <span>I have compared the marked dates, amounts and IBANs with the photos.</span>
      </label>
    </>
  )

  const done = state.status === 'done'
  const sources: Record<Mode, string> = {
    pdf: file?.name ?? 'PDF file',
    text: 'Pasted text',
    // Photos, or the pages of a scan.
    photos: `${photos.length} ${photos.length === 1 ? 'page' : 'pages'} read on this device`,
  }

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <a href="/" className="home" aria-label="Behörden Buddy, start again" onClick={goHome}>
            <Logo />
            <span className="name">Behörden Buddy</span>
          </a>
          <span className="pill">Test letters only</span>
        </div>
      </header>

      <main className={done || reviewing ? 'wide' : undefined}>
        <UpdateNotice />
        {state.status === 'done' ? (
          <>
            <div className="current-file">
              <span className="muted">
                <FileIcon />
                {sample && state.from === 'pdf' ? (
                  <span>
                    Sample letter: {sample.label}
                    {file && (
                      <>
                        {' · '}
                        <FileLink file={file}>Open the letter</FileLink>
                      </>
                    )}
                  </span>
                ) : (
                  <span>{sources[state.from]}</span>
                )}
              </span>
              <button type="button" className="secondary" onClick={startAgain}>
                Analyse another letter
              </button>
            </div>
            <Results
              analysis={state.analysis}
              fromPhotos={state.from === 'photos'}
              hidden={state.hidden}
              translation={translation}
            />
          </>
        ) : (
          <>
            {!reviewing && (
              <div className="intro">
                <h1>What does this letter want from me?</h1>
                <p>Find the deadlines and tasks in a German official letter: a PDF, photos or text.</p>
              </div>
            )}
            {!reviewing && <DemoNotice />}
            {!reviewing && !loading && <SamplePicker onTry={trySample} />}
            <Upload
              mode={mode}
              agreed={agreed}
              hide={hide}
              loading={loading}
              ready={ready}
              sendable={mode !== 'photos' || reviewing}
              confirmation={confirmation}
              onMode={chooseMode}
              onAgree={setAgreed}
              onHide={setHide}
              onSubmit={submit}
            >
              {input}
            </Upload>
            {loading && <Loading onCancel={cancel} />}
            {state.status === 'error' && (
              <div className="notice error" role="alert">
                <WarningIcon />
                <p>{state.message}</p>
              </div>
            )}
          </>
        )}
      </main>
    </>
  )
}
