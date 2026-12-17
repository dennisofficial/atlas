import { createServer } from 'node:http'

import { app } from 'electron'

import { openBrowserFixture } from './browser-action-pane.js'
import { runBrowserAction } from '../browser-action.js'

const PAGE = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Browser action fixture</title></head>
<body style="margin:0;font-family:sans-serif">
<h1 id="title">Browser action fixture</h1>
<button id="increment" style="position:absolute;left:40px;top:80px;width:160px;height:60px">Increment</button>
<form id="form"><input id="field" style="position:absolute;left:40px;top:180px;width:300px;height:40px" /></form>
<div style="position:absolute;top:260px;left:0;height:3000px;width:10px">tall page</div>
<div style="position:absolute;top:450px">Lower section</div>
<div style="position:absolute;top:3000px">Off screen</div>
<div hidden>Hidden text</div>
<button style="position:absolute;left:-100px;top:70px;width:106px;height:30px">Clipped</button>
<script>
  window.clicks = 0
  window.keys = []
  window.submits = 0
  document.getElementById('form').addEventListener('submit', (event) => { event.preventDefault(); window.submits += 1 })
  window.wheels = []
  document.addEventListener('wheel', (event) => window.wheels.push({ dy: event.deltaY, x: event.clientX, y: event.clientY }), { passive: true })
  document.getElementById('increment').addEventListener('click', () => {
    window.clicks += 1
    document.getElementById('title').textContent = 'clicks ' + window.clicks
  })
  document.addEventListener('keydown', (event) => window.keys.push(event.key))
</script>
</body>
</html>`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const parseTarget = (message, tag, label) => {
  const named = label === '' ? `${tag} at` : `${tag} "${label}" at`
  const pattern = new RegExp(`${named} (\\d+), (\\d+)`)
  const match = pattern.exec(message)
  if (match === null) throw new Error(`inspect did not report ${tag} ${label}`)
  return { x: Number(match[1]), y: Number(match[2]) }
}

const valueOf = (webContents, script) => webContents.executeJavaScript(script, true)

const waitUntil = async ({ webContents, script, accept, attempts = 50 }) => {
  let value = await valueOf(webContents, script)
  for (let attempt = 1; attempt < attempts && !accept(value); attempt += 1) {
    await sleep(40)
    value = await valueOf(webContents, script)
  }
  return value
}

const serve = () =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(PAGE)
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })

const run = async () => {
  const server = await serve()
  const { port } = server.address()
  const url = `http://127.0.0.1:${port}/app`
  const { win, webContents, checkControl, close } = await openBrowserFixture(url)
  const report = {}
  const runOne = (input, extra = {}) => runBrowserAction({ webContents, input, ...extra })

  try {
    webContents.setZoomFactor(1)
    const opened = await runOne({ action: 'navigate', url })
    webContents.setZoomFactor(1)
    win.focus()
    webContents.focus()
    await sleep(120)
    report.navigate = { ok: opened.ok, message: opened.message, host: opened.host }
    report.trueHost = '127.0.0.1'

    const inspected = await runOne({ action: 'inspect' })
    report.inspect = { ok: inspected.ok, message: inspected.message }
    const button = parseTarget(inspected.message, 'button', 'Increment')
    const field = parseTarget(inspected.message, 'input', '')
    report.inspectTargets = { button, field }
    report.geometry = await valueOf(
      webContents,
      `(() => {
        const center = (element) => {
          const rect = element.getBoundingClientRect()
          return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
        }
        return {
          button: center(document.getElementById('increment')),
          field: center(document.getElementById('field')),
        }
      })()`,
    )

    const shotSize = await valueOf(
      webContents,
      '({ width: window.innerWidth, height: window.innerHeight })',
    )
    const shot = await runOne({ action: 'screenshot' })
    report.screenshot = {
      ok: shot.ok,
      message: shot.message,
      size: shotSize,
      bytes: shot.jpeg === undefined ? 0 : Buffer.from(shot.jpeg, 'base64').length,
      signature:
        shot.jpeg === undefined
          ? ''
          : Buffer.from(shot.jpeg, 'base64').subarray(0, 2).toString('hex'),
    }

    const pointer = []
    const clicked = await runOne(
      { action: 'click', x: button.x, y: button.y },
      { onPointer: (event) => pointer.push(event) },
    )
    await sleep(120)
    report.click = {
      ok: clicked.ok,
      message: clicked.message,
      pointer,
      clicks: await valueOf(webContents, 'window.clicks'),
    }

    await runOne({ action: 'click', x: field.x, y: field.y })
    await sleep(80)
    report.focused = await valueOf(webContents, 'document.activeElement?.id')
    report.type = await runOne({ action: 'type', text: 'hello' })
    report.field = await waitUntil({
      webContents,
      script: 'document.getElementById("field").value',
      accept: (value) => value === 'hello',
    })

    report.press = await runOne({ action: 'press', key: 'Enter' })
    report.submits = await waitUntil({
      webContents,
      script: 'window.submits',
      accept: (count) => count > 0,
    })
    report.control = await checkControl()
    report.keys = await waitUntil({
      webContents,
      script: 'window.keys',
      accept: (keys) => keys.includes('Escape'),
    })

    webContents.setZoomFactor(2)
    await sleep(150)
    const zoomedInspect = await runOne({ action: 'inspect' })
    const zoomedButton = parseTarget(zoomedInspect.message, 'button', 'Increment')
    const clicksBeforeZoom = await valueOf(webContents, 'window.clicks')
    const zoomedClick = await runOne({ action: 'click', x: zoomedButton.x, y: zoomedButton.y })
    await sleep(120)
    const zoomedSize = await valueOf(
      webContents,
      '({ width: window.innerWidth, height: window.innerHeight })',
    )
    const zoomedShot = await runOne({ action: 'screenshot' })
    report.zoom = {
      factor: webContents.getZoomFactor(),
      inspect: zoomedInspect.ok,
      target: zoomedButton,
      click: {
        ok: zoomedClick.ok,
        message: zoomedClick.message,
        clicks: await valueOf(webContents, 'window.clicks'),
      },
      clicksBefore: clicksBeforeZoom,
      screenshot: { ok: zoomedShot.ok, message: zoomedShot.message, size: zoomedSize },
    }

    webContents.focus()
    await sleep(400)
    await valueOf(webContents, 'window.scrollTo(0, 0)')
    await sleep(100)
    const beforeScroll = await valueOf(webContents, 'Math.round(window.scrollY)')
    report.scroll = await runOne({ action: 'scroll', deltaY: 300 })
    report.scrollMessage = report.scroll.message
    await sleep(200)
    report.scrollY = {
      before: beforeScroll,
      after: await waitUntil({
        webContents,
        script: 'Math.round(window.scrollY)',
        accept: (value) => value > beforeScroll,
      }),
    }
    report.scrolledText = (await runOne({ action: 'inspect' })).message
    report.scrollDebug = await valueOf(
      webContents,
      `({
        wheels: window.wheels,
        focused: document.hasFocus(),
        height: document.documentElement.scrollHeight,
        viewport: window.innerHeight,
      })`,
    )

    const abortController = new AbortController()
    abortController.abort()
    const clicksBeforeAbort = await valueOf(webContents, 'window.clicks')
    report.abortedBefore = await runOne(
      { action: 'click', x: 10, y: 10 },
      { signal: abortController.signal },
    )
    const midController = new AbortController()
    report.abortedDuring = await runOne(
      { action: 'click', x: 10, y: 10 },
      {
        signal: midController.signal,
        onPointer: (event) => {
          if (event.phase === 'move') midController.abort()
        },
      },
    )
    await sleep(120)
    report.abort = { before: clicksBeforeAbort, after: await valueOf(webContents, 'window.clicks') }

    report.destroyed = await runBrowserAction({
      webContents: { isDestroyed: () => true },
      input: { action: 'inspect' },
    })
  } finally {
    close()
    server.close()
  }
  return report
}

const finish = (report) => {
  process.stdout.write(`RESULT ${JSON.stringify(report)}\n`)
  app.quit()
}

app.whenReady().then(() =>
  run()
    .then(finish)
    .catch((error) => finish({ error: String(error?.stack ?? error) })),
)
