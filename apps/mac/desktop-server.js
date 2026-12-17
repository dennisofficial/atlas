import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'

import { paneCommandOf } from './pane-sender.js'
import { validCommand } from './pane-command.js'
import { answerUpdate } from './updates.js'

const PANE_PATH = '/pane'
const DESKTOP_PANE_PATH = '/desktop/pane'
const BROWSER_PATH = '/browser-action'
const SECRET_HEADER = 'x-atlas-desktop-secret'

async function readBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

function respond(response, status, body) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  })
  response.end(payload)
}

export function secretMatches({ provided, secret }) {
  if (typeof provided !== 'string' || typeof secret !== 'string') return false
  const left = Buffer.from(provided)
  const right = Buffer.from(secret)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

const commandOf = (body) => {
  let parsed
  try {
    parsed = JSON.parse(body)
  } catch {
    return null
  }
  const command = paneCommandOf(parsed)
  return command !== null && validCommand(command) ? command : null
}

async function answerBrowser({ browser, request, response }) {
  const control = browser
  if (control === undefined) {
    respond(response, 503, { ok: false, error: 'browser control unavailable' })
    return
  }
  let body
  try {
    body = JSON.parse(await readBody(request))
  } catch {
    respond(response, 400, { ok: false, error: 'invalid request' })
    return
  }
  const abort = new AbortController()
  let settled = false
  response.writeHead(200, {
    'content-type': 'application/x-ndjson',
    'cache-control': 'no-store',
  })
  const write = (line) => {
    if (response.writableEnded || response.destroyed) return
    response.write(`${JSON.stringify(line)}\n`)
  }
  response.on('close', () => {
    if (!settled) abort.abort()
  })
  const onStarted = (activity) => {
    write({ started: { tabId: activity.tabId, host: activity.host } })
  }
  let result
  try {
    result = await control.execute(body, { onStarted, signal: abort.signal })
  } catch {
    result = { ok: false, message: 'The browser action failed' }
  }
  settled = true
  write({ result })
  response.end()
}

export async function startDesktopServer({ panes, updates, secret, browser }) {
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    const answered = answerUpdate({ updates, request, pathname })
    if (answered !== undefined) {
      answered.then(
        ({ status, body }) => {
          if (body === null) {
            response.writeHead(status, { 'content-length': 0 })
            response.end()
            return
          }
          respond(response, status, body)
        },
        (error) => respond(response, 500, { ok: false, error: String(error) }),
      )
      return
    }
    if (pathname === BROWSER_PATH) {
      if (request.method !== 'POST') {
        respond(response, 405, { ok: false, error: 'method not allowed' })
        return
      }
      if (!secretMatches({ provided: request.headers[SECRET_HEADER], secret })) {
        respond(response, 403, { ok: false, error: 'forbidden' })
        return
      }
      void answerBrowser({ browser, request, response })
      return
    }
    if (pathname !== PANE_PATH && pathname !== DESKTOP_PANE_PATH) {
      respond(response, 404, { ok: false, error: 'not found' })
      return
    }
    if (request.method !== 'POST') {
      respond(response, 405, { ok: false, error: 'method not allowed' })
      return
    }
    if (!secretMatches({ provided: request.headers[SECRET_HEADER], secret })) {
      respond(response, 403, { ok: false, error: 'forbidden' })
      return
    }
    void readBody(request)
      .then((body) => {
        const command = commandOf(body)
        if (command === null) {
          respond(response, 400, { ok: false, error: 'invalid command' })
          return
        }
        panes.apply(command)
        respond(response, 200, { ok: true })
      })
      .catch((error) => respond(response, 500, { ok: false, error: String(error) }))
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return { server, origin: `http://127.0.0.1:${server.address().port}` }
}

export function errorPage(error) {
  const message = error instanceof Error ? error.message : String(error)
  const html = `<!doctype html><meta charset="utf-8"><title>Atlas could not start</title>
<body style="font: 15px -apple-system, system-ui; padding: 40px; color: #111">
<h1 style="font-size: 20px">Atlas could not start</h1>
<pre style="white-space: pre-wrap; color: #555">${message.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre>
</body>`
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}
