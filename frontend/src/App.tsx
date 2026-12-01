import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { analyzeLetter, ApiError } from './api'
import { checkFile, MAX_UPLOAD_MB } from './format'
import { Results } from './Results'
import type { Analysis } from './types'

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
    <div className="loading">
      <div className="spinner" aria-hidden="true" />
      <div>
        <p role="status">Reading your letter. This can take up to a minute.</p>
        <p className="muted" aria-hidden="true">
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

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    request.current?.abort()
    const chosen = event.target.files?.[0] ?? null
    const problem = chosen && checkFile(chosen)
    setFile(problem ? null : chosen)
    // Every letter is a separate decision to send it to the AI service.
    setAgreed(false)
    setState(problem ? { status: 'error', message: problem } : { status: 'idle' })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file || !agreed) return

    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState({ status: 'loading' })
    try {
      const analysis = await analyzeLetter(file, controller.signal)
      if (!controller.signal.aborted) setState({ status: 'done', analysis })
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
      setState({ status: 'error', message })
    }
  }

  const loading = state.status === 'loading'

  return (
    <main>
      <header>
        <h1>Behörden Buddy</h1>
        <p>Find the deadlines and tasks in a German official letter.</p>
      </header>

      <form className="card" onSubmit={submit}>
        <label htmlFor="letter">Letter (PDF, up to {MAX_UPLOAD_MB} MB)</label>
        <input
          id="letter"
          type="file"
          accept="application/pdf,.pdf"
          disabled={loading}
          onChange={chooseFile}
        />
        <label className="consent">
          <input
            type="checkbox"
            checked={agreed}
            disabled={!file || loading}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          <span>
            This is a made-up test letter, and I agree to send its text to the AI service. Do not use real
            letters.
          </span>
        </label>
        <button type="submit" disabled={!file || !agreed || loading}>
          Analyse letter
        </button>
      </form>

      {loading && <Loading onCancel={cancel} />}
      {state.status === 'error' && (
        <div className="error" role="alert">
          {state.message}
        </div>
      )}
      {state.status === 'done' && <Results analysis={state.analysis} />}
    </main>
  )
}
