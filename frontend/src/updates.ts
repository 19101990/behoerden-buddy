// Registers the service worker (sw/sw.ts) and tells the page when a new
// version of the app is ready. It only starts when the user chooses to reload,
// so that a letter being checked is not lost.

let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()

export function subscribeToUpdates(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isUpdateReady(): boolean {
  return waiting !== null
}

function found(worker: ServiceWorker) {
  waiting = worker
  for (const listener of listeners) listener()
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.register('/sw.js')
  const { serviceWorker } = navigator

  // Without a controller this is the first install, not an update.
  if (registration.waiting && serviceWorker.controller) found(registration.waiting)
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && serviceWorker.controller) found(worker)
    })
  })

  // An installed app can stay open for days, so look again whenever it is shown.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {})
  })
}

/** Starts the new version and reloads the page with it. */
export function applyUpdate() {
  if (!waiting) return
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
    once: true,
  })
  waiting.postMessage({ type: 'skip-waiting' })
}
