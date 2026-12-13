// Files shared to the installed app from other apps, on Android. The service
// worker receives them (sw/sw.ts) and hands them to the page, which collects
// them here. They are never stored.

import { isPdf } from './format.ts'

/** Set by the service worker when it sends the page here with shared files. */
const SHARED_PARAMETER = 'shared'
/** How long to wait for the service worker to hand over the files. */
const WAIT_MS = 5000

export type Shared<T> =
  | { kind: 'pdf'; file: T }
  | { kind: 'photos'; files: T[] }
  | { kind: 'problem'; message: string }

/** Decides what the shared files are: one PDF, or photos of one letter. */
export function sortShared<T extends { name: string; type: string }>(files: T[]): Shared<T> | null {
  if (files.length === 0) return null
  const pdfs = files.filter(isPdf)
  if (pdfs.length === 0) return { kind: 'photos', files }
  if (files.length === 1) return { kind: 'pdf', file: pdfs[0]! }
  return { kind: 'problem', message: 'Share one PDF, or photos of one letter.' }
}

/** Collects the shared files, if the page was opened by sharing to the app. */
export async function receiveShared(): Promise<File[]> {
  const url = new URL(location.href)
  if (!url.searchParams.has(SHARED_PARAMETER)) return []
  // A reload must not ask for the files again.
  url.searchParams.delete(SHARED_PARAMETER)
  history.replaceState(null, '', url)

  const { serviceWorker } = navigator
  const controller = serviceWorker?.controller
  if (!controller) return []

  return new Promise((resolve) => {
    const timer = setTimeout(() => finish([]), WAIT_MS)
    function listen(event: MessageEvent) {
      if (event.data?.type !== 'shared' || !Array.isArray(event.data.files)) return
      finish(event.data.files.filter((file: unknown) => file instanceof File))
    }
    function finish(files: File[]) {
      clearTimeout(timer)
      serviceWorker.removeEventListener('message', listen)
      resolve(files)
    }
    serviceWorker.addEventListener('message', listen)
    serviceWorker.startMessages()
    controller.postMessage({ type: 'share-ready' })
  })
}
