// Starts the backend and the website together: node dev.mjs
// Use --no-open to start without opening the browser.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const ROOT = import.meta.dirname
const BACKEND = join(ROOT, 'backend')
const FRONTEND = join(ROOT, 'frontend')
const VITE = join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js')
const HEALTH_URL = 'http://127.0.0.1:8000/health'
const WEBSITE_URL = 'http://localhost:5173'
const START_TIMEOUT_MS = 60_000
const WINDOWS = process.platform === 'win32'

const children = []
let stopping = false

function stop(exitCode) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.pid === undefined || child.exitCode !== null) continue
    // uv starts Python as another process, so stop the whole tree.
    if (WINDOWS) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGTERM')
  }
  process.exit(exitCode)
}

function fail(message) {
  console.error(`\n${message}`)
  stop(1)
}

function start(name, command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: 'inherit', detached: !WINDOWS })
  children.push(child)
  child.on('error', (error) =>
    fail(
      error.code === 'ENOENT'
        ? `${command} was not found. Install it or restart your terminal.`
        : `The ${name} could not be started: ${error.message}`,
    ),
  )
  child.on('exit', () => fail(`The ${name} stopped. Stopping everything.`))
}

function isPortFree(port, host) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(port, host, () => server.close(() => resolve(true)))
  })
}

async function waitForBackend() {
  const end = Date.now() + START_TIMEOUT_MS
  while (Date.now() < end) {
    try {
      if ((await fetch(HEALTH_URL)).ok) return true
    } catch {
      // Not ready yet.
    }
    await sleep(300)
  }
  return false
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0))

if (!existsSync(VITE)) fail('The website packages are missing. Run "npm ci" in frontend/ first.')
for (const [port, host] of [
  [8000, '127.0.0.1'],
  [5173, 'localhost'],
]) {
  if (!(await isPortFree(port, host))) {
    fail(`Port ${port} is already in use. Is the app already running in another terminal?`)
  }
}

const uvArgs = ['run', '--locked']
if (existsSync(join(ROOT, '.env'))) uvArgs.push('--env-file', '../.env')
else console.warn('There is no .env file, so letters cannot be analysed. See README.md.')

start('backend', 'uv', [...uvArgs, 'python', '-m', 'uvicorn', 'app.main:app'], BACKEND)
if (!(await waitForBackend())) fail('The backend did not start in time.')

const viteArgs = [VITE, '--port', '5173', '--strictPort']
if (!process.argv.includes('--no-open')) viteArgs.push('--open')
start('website', process.execPath, viteArgs, FRONTEND)

console.log(`\nWebsite: ${WEBSITE_URL}\nPress Ctrl+C to stop both servers.\n`)
