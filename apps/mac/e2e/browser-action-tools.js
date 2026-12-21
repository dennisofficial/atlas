import { sleep, valueOf, waitUntil } from './browser-action-support.js'
import { runFrameDialogChecks } from './browser-action-frame-dialogs.js'

const maybe = (message, name) => new RegExp(`"${name}" @(e\\d+)`).exec(message)?.[1]

const bytesOf = (text) => Buffer.from(text).toString('base64')

const fileOf = ({ name, text }) => ({
  name,
  mimeType: 'text/plain',
  base64: bytesOf(text),
})

const centerOf = (webContents, id) =>
  valueOf(
    webContents,
    `(() => {
      const rect = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect()
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
    })()`,
  )

const selectionOf = (webContents) =>
  valueOf(
    webContents,
    `(() => {
      const field = document.getElementById('field')
      return { start: field.selectionStart, end: field.selectionEnd, length: field.value.length }
    })()`,
  )

const snapshotRefs = (message) => ({
  field: maybe(message, 'Field'),
  menu: maybe(message, 'Menu box'),
  dbl: maybe(message, 'Double'),
  slider: maybe(message, 'Slider'),
  card: maybe(message, 'Card'),
  drop: maybe(message, 'Drop zone'),
  late: maybe(message, 'Late'),
  remove: maybe(message, 'Remove'),
  removable: maybe(message, 'Remove me'),
  logger: maybe(message, 'Log'),
  fetch: maybe(message, 'Fetch'),
  alert: maybe(message, 'Alert'),
  confirm: maybe(message, 'Confirm'),
  prompt: maybe(message, 'Prompt'),
  counter: maybe(message, 'Counter'),
  file: maybe(message, 'Doc file'),
  frameFile: maybe(message, 'Frame file'),
  frameAlert: maybe(message, 'Frame alert'),
  frameConfirm: maybe(message, 'Frame confirm'),
  download: maybe(message, 'Download'),
})

const clickRun = async (run, ref, extra = {}) => {
  const startedAt = Date.now()
  const result = await run({ action: 'click', ref, ...extra })
  return { ...result, elapsedMs: Date.now() - startedAt }
}

export const runToolChecks = async ({ webContents, runOne, runCall, base }) => {
  const report = {}
  const nav = await runCall({ action: 'navigate', url: `${base}/tools` })
  report.navigate = { ok: nav.ok, message: nav.message }
  const snapshot = await runCall({ action: 'snapshot' })
  report.snapshot = { ok: snapshot.ok, message: snapshot.message }
  const refs = snapshotRefs(snapshot.message)
  report.refs = refs
  const call = runCall
  const focus = await valueOf(
    webContents,
    '({ hasFocus: document.hasFocus(), active: document.activeElement?.tagName ?? "" })',
  )
  await clickRun(call, refs.counter)
  const viaCall = await valueOf(webContents, 'window.clicks')
  await clickRun(runOne, refs.counter)
  const viaRunOne = await valueOf(webContents, 'window.clicks')
  report.diag = { focus, viaCall, viaRunOne }

  const right = await clickRun(call, refs.menu, { button: 'right' })
  report.right = {
    ok: right.ok,
    message: right.message,
    menu: await waitUntil({
      webContents,
      script: 'window.menuAt',
      accept: (value) => value !== null,
    }),
  }
  const dbl = await clickRun(call, refs.dbl, { count: 2 })
  report.dbl = {
    ok: dbl.ok,
    message: dbl.message,
    clicks: await waitUntil({
      webContents,
      script: 'window.dblClicks',
      accept: (value) => value > 0,
    }),
  }

  const chord = process.platform === 'darwin' ? 'Meta+a' : 'Control+a'
  const selectAll = await clickRun(call, refs.field)
  const selected = await call({ action: 'press', key: chord })
  report.selectAll = {
    ok: selected.ok,
    chord,
    message: selected.message,
    selection: await selectionOf(webContents),
    fieldClicked: selectAll.ok,
  }
  const meta = await call({ action: 'press', key: 'Meta+a' })
  report.meta = {
    ok: meta.ok,
    last: await waitUntil({
      webContents,
      script: 'window.keys[window.keys.length - 1] ?? null',
      accept: (value) => value !== null && value.meta === true,
    }),
  }
  const shifted = await call({ action: 'press', key: 'Shift+Tab' })
  report.shiftTab = {
    ok: shifted.ok,
    active: await waitUntil({
      webContents,
      script: 'document.activeElement?.id ?? ""',
      accept: (value) => value === 'before',
    }),
    last: await waitUntil({
      webContents,
      script: 'window.keys[window.keys.length - 1] ?? null',
      accept: (value) => value !== null && value.shift === true,
    }),
    activeBefore: 'before',
  }

  const sliderCentre = await centerOf(webContents, 'slider')
  const drag = await call({
    action: 'drag',
    ref: refs.slider,
    toX: sliderCentre.x + 150,
    toY: sliderCentre.y,
  })
  report.drag = {
    ok: drag.ok,
    message: drag.message,
    value: await waitUntil({
      webContents,
      script: 'window.dragValue',
      accept: (value) => value > sliderCentre.x,
    }),
  }
  const html5 = await call({ action: 'drag', ref: refs.card, toRef: refs.drop })
  report.html5 = {
    ok: html5.ok,
    message: html5.message,
    dropped: await valueOf(webContents, 'window.html5Dropped'),
    text: await waitUntil({
      webContents,
      script: "document.getElementById('out').textContent",
      accept: (value) => value === 'dropped card',
    }),
  }

  await clickRun(call, refs.late)
  const waitText = await call({ action: 'wait', text: 'Arrived later', timeoutMs: 5000 })
  await clickRun(call, refs.remove)
  const waitGone = await call({ action: 'wait', ref: refs.removable, gone: true, timeoutMs: 5000 })
  const waitUrl = await call({ action: 'wait', urlIncludes: '/tools', timeoutMs: 2000 })
  const waitTimeout = await call({ action: 'wait', text: 'Never appears', timeoutMs: 300 })
  report.wait = {
    text: { ok: waitText.ok, message: waitText.message },
    gone: { ok: waitGone.ok, message: waitGone.message },
    url: { ok: waitUrl.ok, message: waitUrl.message },
    timeout: { ok: waitTimeout.ok, message: waitTimeout.message },
  }

  const evaluated = await call({
    action: 'eval',
    script: '({ title: document.title, count: window.clicks })',
  })
  report.eval = { ok: evaluated.ok, message: evaluated.message }

  const logged = await clickRun(call, refs.logger)
  const consoleReport = await call({ action: 'console' })
  report.observe = { ok: logged.ok, message: logged.message, console: consoleReport.message }
  await clickRun(call, refs.fetch)
  await sleep(200)
  const networkReport = await call({ action: 'network', text: '/missing' })
  report.network = { ok: networkReport.ok, message: networkReport.message }

  const alert = await clickRun(call, refs.alert)
  const confirm = await clickRun(call, refs.confirm)
  const blocked = await call({ action: 'snapshot' })
  const dismissed = await call({ action: 'dialog', accept: false })
  const afterDismiss = await call({ action: 'snapshot' })
  const outcome = await waitUntil({
    webContents,
    script: 'document.getElementById("out").textContent',
    accept: (value) => value === 'dismissed',
  })
  const confirmAgain = await clickRun(call, refs.confirm)
  const accepted = await call({ action: 'dialog', accept: true })
  const acceptedOutcome = await waitUntil({
    webContents,
    script: 'document.getElementById("out").textContent',
    accept: (value) => value === 'confirmed',
  })
  const prompt = await clickRun(call, refs.prompt)
  const promptDialog = await call({ action: 'dialog', accept: true, text: 'Atlas' })
  report.dialogs = {
    alert: { ok: alert.ok, message: alert.message, elapsedMs: alert.elapsedMs },
    confirm: { ok: confirm.ok, message: confirm.message, elapsedMs: confirm.elapsedMs },
    blocked: { ok: blocked.ok, message: blocked.message },
    dismissed: { ok: dismissed.ok, message: dismissed.message },
    afterDismiss: { ok: afterDismiss.ok, outcome },
    confirmAgain: { ok: confirmAgain.ok, message: confirmAgain.message },
    accepted: { ok: accepted.ok, message: accepted.message, outcome: acceptedOutcome },
    prompt: { ok: prompt.ok, message: prompt.message },
    promptDialog: { ok: promptDialog.ok, message: promptDialog.message },
  }

  const frameDialogs = await runFrameDialogChecks({ webContents, call, clickRun, refs })
  report.frameDialogs = frameDialogs

  const upload = await call(
    { action: 'upload', ref: refs.file },
    {
      files: [fileOf({ name: 'a.txt', text: 'hello' })],
    },
  )
  const frameUpload = await call(
    { action: 'upload', ref: refs.frameFile },
    {
      files: [fileOf({ name: 'b.txt', text: 'hi' })],
    },
  )
  report.upload = {
    ok: upload.ok,
    message: upload.message,
    files: await waitUntil({
      webContents,
      script: 'window.uploaded',
      accept: (value) => value.length > 0,
    }),
    frame: {
      ok: frameUpload.ok,
      message: frameUpload.message,
      files: await waitUntil({
        webContents,
        script: 'window.frameUploads[0] ?? []',
        accept: (value) => value.length > 0,
      }),
    },
  }

  const beforeBatch = await valueOf(webContents, 'window.clicks')
  const batch = await runCall({
    action: 'batch',
    steps: [
      { action: 'click', ref: refs.counter },
      { action: 'click', ref: refs.counter },
    ],
  })
  report.batch = {
    ok: batch.ok,
    message: batch.message,
    delta: (await valueOf(webContents, 'window.clicks')) - beforeBatch,
  }
  const failing = await runCall({
    action: 'batch',
    steps: [
      { action: 'click', ref: refs.counter },
      { action: 'fill', ref: 'e99999', text: 'x' },
    ],
  })
  report.batchFailure = { ok: failing.ok, message: failing.message }

  const download = await clickRun(call, refs.download)
  await sleep(300)
  report.download = { ok: download.ok, message: download.message }

  const back = await call({ action: 'back' })
  const forward = await call({ action: 'forward' })
  const reload = await call({ action: 'reload' })
  report.history = {
    back: { ok: back.ok, message: back.message },
    forward: { ok: forward.ok, message: forward.message },
    reload: { ok: reload.ok, message: reload.message },
  }

  const closed = await runCall({ action: 'close' })
  report.close = { ok: closed.ok, message: closed.message }
  return report
}
