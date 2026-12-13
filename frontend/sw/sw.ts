// The service worker, which makes the app installable and lets it open without
// a connection. It keeps the app's own files and the text-recognition and PDF
// files, but never letters or analyses: requests to the backend, sample
// letters and shared files are not stored.
//
// This file must not import anything, so that the build makes it a plain
// script. service-worker.ts puts the BUILD object in front of it.

export {}

interface Build {
  /** Changes whenever the app's own files change. */
  version: string
  /** The app's own files, kept when this version is installed. */
  shell: string[]
  /** Changes when the text-recognition and PDF files change. */
  libraries: string
}

declare const self: ServiceWorkerGlobalScope & { BUILD: Build }

const { version, shell, libraries } = self.BUILD
const SHELL_CACHE = `shell-${version}`
const LIBRARY_CACHE = `libraries-${libraries}`
/** Kept the first time they are used, because they are large (about 5 MB). */
const LIBRARY_PATHS = ['/ocr/', '/pdfjs/']
/** The path that Android posts shared files to, from manifest.webmanifest. */
const SHARE_PATH = '/share'
/** How long shared files wait for the page to collect them. */
const SHARE_WAIT_MS = 30_000

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      // Bypass the browser's HTTP cache, which may hold files of the old version.
      await cache.addAll(shell.map((path) => new Request(path, { cache: 'reload' })))
    })(),
  )
  // The new version waits until the user chooses to reload (see src/updates.ts).
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== SHELL_CACHE && name !== LIBRARY_CACHE) await caches.delete(name)
      }
      // Control the page that installed the app, so that sharing works right away.
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') void self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.method === 'POST' && url.pathname === SHARE_PATH) {
    // The page collects the files when it has loaded (see src/share.ts).
    event.respondWith(Response.redirect('/?shared', 303))
    event.waitUntil(passOnShare(request))
    return
  }
  if (request.method !== 'GET') return

  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fromShell('/', request))
  } else if (shell.includes(url.pathname)) {
    event.respondWith(fromShell(url.pathname, request))
  } else if (LIBRARY_PATHS.some((path) => url.pathname.startsWith(path))) {
    event.respondWith(fromLibraries(request))
  }
  // Everything else, such as /api/ and sample letters, goes to the network as usual.
})

async function fromShell(path: string, request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE)
  return (await cache.match(path)) ?? fetch(request)
}

async function fromLibraries(request: Request): Promise<Response> {
  const cache = await caches.open(LIBRARY_CACHE)
  const cached = await cache.match(request, { ignoreSearch: true })
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

/** Hands shared files to the page that asks for them, without storing them. */
async function passOnShare(request: Request) {
  const data = await request.formData()
  const files = data.getAll('letter').filter((value) => value instanceof File)
  const client = await nextShareRequest()
  client?.postMessage({ type: 'shared', files })
}

function nextShareRequest(): Promise<Client | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      self.removeEventListener('message', listen)
      resolve(null)
    }, SHARE_WAIT_MS)
    function listen(event: ExtendableMessageEvent) {
      if (event.data?.type !== 'share-ready' || !(event.source instanceof Client)) return
      clearTimeout(timer)
      self.removeEventListener('message', listen)
      resolve(event.source)
    }
    self.addEventListener('message', listen)
  })
}
