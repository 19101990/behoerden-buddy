import { useEffect, useState } from 'react'
import { fetchHealth } from './api'

type BackendState = 'checking' | 'connected' | 'unavailable'

const labels: Record<BackendState, string> = {
  checking: 'Checking backend…',
  connected: 'Backend connected',
  unavailable: 'Backend unavailable',
}

export function App() {
  const [backend, setBackend] = useState<BackendState>('checking')

  useEffect(() => {
    const controller = new AbortController()

    fetchHealth(controller.signal)
      .then(() => setBackend('connected'))
      .catch(() => {
        if (!controller.signal.aborted) setBackend('unavailable')
      })

    return () => controller.abort()
  }, [])

  return (
    <main>
      <h1>Behörden Buddy</h1>
      <p role="status">{labels[backend]}</p>
    </main>
  )
}
