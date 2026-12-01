import { useEffect, useRef, useState } from 'react'
import { analyzeLetter, ApiError } from './api'
import { checkFile } from './format'
import { FileIcon, Logo, WarningIcon } from './icons'
import { Results } from './Results'
import type { Analysis } from './types'
import { Upload } from './Upload'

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
  const [file, setFile] = useState<File | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [state, setState] = useState<State>({ status: 'idle' })
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  function cancel() {
    request.current?.abort()
    setState({ status: 'idle' })
  }

  function chooseFile(chosen: File | null) {
    request.current?.abort()
    const problem = chosen && checkFile(chosen)
    setFile(problem ? null : chosen)
    // Every letter is a separate decision to send it to the AI service.
    setAgreed(false)
    setState(problem ? { status: 'error', message: problem } : { status: 'idle' })
  }

  async function analyse(letter: File) {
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
                <span>{file?.name}</span>
              </span>
              <button type="button" className="secondary" onClick={() => chooseFile(null)}>
                Analyse another letter
              </button>
            </div>
            <Results analysis={state.analysis} />
          </>
        ) : (
          <>
            <div className="intro">
              <h1>What does this letter want from me?</h1>
              <p>Find the deadlines and tasks in a German official letter.</p>
            </div>
            <Upload
              file={file}
              agreed={agreed}
              loading={loading}
              onChoose={chooseFile}
              onAgree={setAgreed}
              onSubmit={() => file && analyse(file)}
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
