import { createServer } from 'node:http'

import { app } from 'electron'

import { runBackgroundChecks, runHiddenChecks } from './browser-action-background.js'
import { FORM_PAGE } from './browser-action-form-page.js'
import { runFrameChecks } from './browser-action-frames.js'
import { runFormChecks } from './browser-action-forms.js'
import { runScrollDuringClick } from './browser-action-scroll.js'
import { openBrowserFixture } from './browser-action-pane.js'
import { FRAME_PAGE, NEXT_PAGE, PAGE } from './browser-action-pages.js'
import { refOf, sleep, valueOf, waitUntil } from './browser-action-support.js'
import { runBrowserAction } from '../browser-action.js'

const serve = (crossOrigin) =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      const pages = {
        '/next': NEXT_PAGE,
        '/form': FORM_PAGE,
        '/frame-same': FRAME_PAGE('Same'),
        '/frame-cross': FRAME_PAGE('Cross'),
      }
      response.end((pages[request.url] ?? PAGE).replace('__CROSS__', crossOrigin))
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })

const serveCross = () =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(FRAME_PAGE('Cross'))
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })

const run = async () => {
  const cross = await serveCross()
  const crossOrigin = `http://localhost:${cross.address().port}`
  const server = await serve(crossOrigin)
  const { port } = server.address()
  const url = `http://127.0.0.1:${port}/app`
  const { win, webContents, checkControl, hide, openBackground, close } =
    await openBrowserFixture(url)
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

    const snapshot = await runOne({ action: 'snapshot' })
    report.snapshot = { ok: snapshot.ok, message: snapshot.message }
    report.refs = {
      increment: refOf(snapshot.message, 'button "Increment" @(e\\d+)'),
      field: refOf(snapshot.message, 'textbox "Email" @(e\\d+)'),
      secret: refOf(snapshot.message, 'textbox "Password" @(e\\d+)'),
      remember: refOf(snapshot.message, 'checkbox "Remember me" @(e\\d+)'),
      country: refOf(snapshot.message, 'combobox "Country" @(e\\d+)'),
      reveal: refOf(snapshot.message, 'clickable "Reveal details" @(e\\d+)'),
      far: refOf(snapshot.message, 'button "Far away" @(e\\d+)'),
      next: refOf(snapshot.message, 'link "Second page" @(e\\d+)'),
      shadow: refOf(snapshot.message, 'button "Shadow action" @(e\\d+)'),
    }
    report.full = (await runOne({ action: 'snapshot', full: true })).message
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
      { action: 'click', x: report.geometry.button.x, y: report.geometry.button.y },
      { onPointer: (event) => pointer.push(event) },
    )
    await sleep(120)
    report.click = {
      ok: clicked.ok,
      message: clicked.message,
      pointer,
      clicks: await valueOf(webContents, 'window.clicks'),
    }

    await runOne({ action: 'click', x: report.geometry.field.x, y: report.geometry.field.y })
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

    report.fill = await runOne({
      action: 'fill',
      ref: report.refs.field,
      text: 'hello@example.com',
    })
    report.filled = await waitUntil({
      webContents,
      script: 'document.getElementById("field").value',
      accept: (value) => value === 'hello@example.com',
    })
    report.fillClear = await runOne({ action: 'fill', ref: report.refs.field, text: '' })
    report.cleared = await waitUntil({
      webContents,
      script: 'document.getElementById("field").value',
      accept: (value) => value === '',
    })
    report.typeRef = await runOne({ action: 'type', text: 'typed' })
    report.typedRef = await waitUntil({
      webContents,
      script: 'document.getElementById("field").value',
      accept: (value) => value === 'typed',
    })
    report.password = await runOne({
      action: 'fill',
      ref: report.refs.secret,
      text: 'hunter2',
    })
    report.passwordValue = await waitUntil({
      webContents,
      script: 'document.getElementById("secret").value',
      accept: (value) => value === 'hunter2',
    })
    report.select = await runOne({ action: 'select', ref: report.refs.country, text: 'Canada' })
    report.country = await waitUntil({
      webContents,
      script: 'document.getElementById("country").value',
      accept: (value) => value === 'ca',
    })

    report.scrolledClick = await runScrollDuringClick({ webContents, runOne })

    report.reveal = await runOne({ action: 'click', ref: report.refs.reveal })
    await sleep(80)
    report.confirmShown = await valueOf(webContents, 'document.getElementById("confirm") !== null')

    report.shadow = await runOne({ action: 'click', ref: report.refs.shadow })
    await sleep(80)
    report.shadowClicks = await valueOf(webContents, 'window.shadowClicks')

    const farBefore = await valueOf(webContents, 'Math.round(window.scrollY)')
    report.far = await runOne({ action: 'click', ref: report.refs.far })
    await sleep(80)
    report.farClicks = await valueOf(webContents, 'window.farClicks')
    report.farScroll = {
      before: farBefore,
      after: await waitUntil({
        webContents,
        script: 'Math.round(window.scrollY)',
        accept: (value) => value > farBefore,
      }),
    }

    webContents.setZoomFactor(1)
    webContents.focus()
    await valueOf(webContents, 'window.scrollTo(0, 0)')
    await sleep(120)
    const beforeScroll = await valueOf(webContents, 'Math.round(window.scrollY)')
    report.scroll = await runOne({ action: 'scroll', deltaY: 300 })
    await sleep(200)
    report.scrollY = {
      before: beforeScroll,
      after: await waitUntil({
        webContents,
        script: 'Math.round(window.scrollY)',
        accept: (value) => value > beforeScroll,
      }),
    }
    report.scrollDebug = await valueOf(
      webContents,
      `({
        wheels: window.wheels,
        focused: document.hasFocus(),
        height: document.documentElement.scrollHeight,
        viewport: window.innerHeight,
      })`,
    )

    await valueOf(webContents, 'window.scrollTo(0, 0)')
    webContents.setZoomFactor(2)
    await sleep(150)
    const zoomedSnapshot = await runOne({ action: 'snapshot' })
    const clicksBeforeZoom = await valueOf(webContents, 'window.clicks')
    const zoomedClick = await runOne({
      action: 'click',
      ref: refOf(zoomedSnapshot.message, 'button "Increment" @(e\\d+)'),
    })
    await sleep(120)
    const zoomedSize = await valueOf(
      webContents,
      '({ width: window.innerWidth, height: window.innerHeight })',
    )
    const zoomedShot = await runOne({ action: 'screenshot' })
    report.zoom = {
      factor: webContents.getZoomFactor(),
      inspect: zoomedSnapshot.ok,
      click: {
        ok: zoomedClick.ok,
        message: zoomedClick.message,
        clicks: await valueOf(webContents, 'window.clicks'),
      },
      clicksBefore: clicksBeforeZoom,
      screenshot: { ok: zoomedShot.ok, message: zoomedShot.message, size: zoomedSize },
    }

    webContents.setZoomFactor(1)
    await sleep(120)
    report.form = await runFormChecks({ url: `http://127.0.0.1:${port}/form`, webContents, runOne })
    await runOne({ action: 'navigate', url })
    await sleep(120)

    report.frames = await runFrameChecks({
      webContents,
      runOne,
      nextUrl: `http://127.0.0.1:${port}/next`,
    })
    await runOne({ action: 'navigate', url })
    await sleep(120)

    report.hidden = await runHiddenChecks({ webContents, runOne, hide })
    report.background = await runBackgroundChecks({ url, openBackground })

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

    webContents.setZoomFactor(1)
    await sleep(120)
    const nextSnapshot = await runOne({ action: 'snapshot' })
    report.nextPage = await runOne({
      action: 'click',
      ref: refOf(nextSnapshot.message, 'link "Second page" @(e\\d+)'),
    })
    await sleep(120)
    report.nextLocation = await valueOf(webContents, 'location.pathname')

    report.destroyed = await runBrowserAction({
      webContents: { isDestroyed: () => true },
      input: { action: 'snapshot' },
    })
  } finally {
    close()
    server.close()
    cross.close()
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
