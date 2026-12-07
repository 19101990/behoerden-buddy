import { useEffect, useRef, useState } from 'react'
import { analyzeLetter, ApiError } from './api'
import { checkFile } from './format'
import { FileIcon, Logo, WarningIcon } from './icons'
import { Results } from './Results'
import type { Analysis } from './types'
import { Upload, type Mode } from './Upload'

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; analysis: Analysis }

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

export function App() {
  const [mode, setMode] = useState<Mode>('pdf')
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [state, setState] = useState<State>({ status: 'idle' })
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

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
    setFile(problem ? null : chosen)
    setAgreed(false)
    setState(problem ? { status: 'error', message: problem } : { status: 'idle' })
  }

  function changeText(changed: string) {
    setText(changed)
    if (!changed.trim()) setAgreed(false)
    if (state.status === 'error') setState({ status: 'idle' })
  }

  function startAgain() {
    chooseFile(null)
    setText('')
  }

  async function analyse(letter: File | string) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState({ status: 'loading' })
    try {
      const analysis = await analyzeLetter(letter, controller.signal)
      if (!controller.signal.aborted) setState({ status: 'done', analysis })
    } catch (error) {
      if (controller.signal.aborted) return
      const message =
        error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
      setState({ status: 'error', message })
    }
  }

  const loading = state.status === 'loading'

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <Logo />
          <span className="name">Behörden Buddy</span>
          <span className="pill">Test letters only</span>
        </div>
      </header>

      <main className={state.status === 'done' ? 'wide' : undefined}>
        {state.status === 'done' ? (
          <>
            <div className="current-file">
              <span className="muted">
                <FileIcon />
                <span>{state.analysis.source === 'text' ? 'Pasted text' : file?.name}</span>
              </span>
              <button type="button" className="secondary" onClick={startAgain}>
                Analyse another letter
              </button>
            </div>
            <Results analysis={state.analysis} />
          </>
        ) : (
          <>
            <div className="intro">
              <h1>What does this letter want from me?</h1>
              <p>Find the deadlines and tasks in a German official letter, as a PDF or pasted text.</p>
            </div>
            <Upload
              mode={mode}
              file={file}
              text={text}
              agreed={agreed}
              loading={loading}
              onMode={chooseMode}
              onChoose={chooseFile}
              onText={changeText}
              onAgree={setAgreed}
              onSubmit={() => {
                if (mode === 'text') analyse(text)
                else if (file) analyse(file)
              }}
            />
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
