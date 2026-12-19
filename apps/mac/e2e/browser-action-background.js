import { runBrowserAction } from '../browser-action.js'
import { refOf, sleep, valueOf, waitUntil } from './browser-action-support.js'

export const runHiddenChecks = async ({ webContents, runOne, hide }) => {
  hide()
  await sleep(200)
  const snapshot = await runOne({ action: 'snapshot' })
  const refs = {
    increment: refOf(snapshot.message, 'button "Increment" @(e\\d+)'),
    field: refOf(snapshot.message, 'textbox "Email" @(e\\d+)'),
  }
  const clicksBefore = await valueOf(webContents, 'window.clicks')
  const click = await runOne({ action: 'click', ref: refs.increment })
  await sleep(150)
  const fill = await runOne({ action: 'fill', ref: refs.field, text: 'hidden@example.com' })
  const field = await waitUntil({
    webContents,
    script: 'document.getElementById("field").value',
    accept: (value) => value === 'hidden@example.com',
  })
  const press = await runOne({ action: 'press', key: 'Enter' })
  const shot = await runOne({ action: 'screenshot' })
  return {
    snapshot: { ok: snapshot.ok, hasIncrement: snapshot.message.includes('button "Increment"') },
    click: {
      ok: click.ok,
      before: clicksBefore,
      after: await waitUntil({
        webContents,
        script: 'window.clicks',
        accept: (count) => count > clicksBefore,
      }),
    },
    fill: { ok: fill.ok, value: field },
    press: {
      ok: press.ok,
      submits: await waitUntil({
        webContents,
        script: 'window.submits',
        accept: (count) => count > 0,
      }),
    },
    screenshot: {
      ok: shot.ok,
      message: shot.message,
      bytes: shot.jpeg === undefined ? 0 : Buffer.from(shot.jpeg, 'base64').length,
      signature:
        shot.jpeg === undefined
          ? ''
          : Buffer.from(shot.jpeg, 'base64').subarray(0, 2).toString('hex'),
    },
  }
}

export const runBackgroundChecks = async ({ url, openBackground }) => {
  const background = await openBackground(url)
  const backgroundValue = (script) => valueOf(background.webContents, script)
  const geometry = await backgroundValue(
    `(() => { const r = document.getElementById('increment').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) } })()`,
  )
  const click = await runBrowserAction({
    webContents: background.webContents,
    input: { action: 'click', x: geometry.x, y: geometry.y },
  })
  await sleep(150)
  const shot = await runBrowserAction({
    webContents: background.webContents,
    input: { action: 'screenshot' },
  })
  return {
    tabId: background.tabId,
    viewport: await backgroundValue('({ width: window.innerWidth, height: window.innerHeight })'),
    click: { ok: click.ok, clicks: await backgroundValue('window.clicks') },
    screenshot: {
      ok: shot.ok,
      message: shot.message,
      bytes: shot.jpeg === undefined ? 0 : Buffer.from(shot.jpeg, 'base64').length,
      signature:
        shot.jpeg === undefined
          ? ''
          : Buffer.from(shot.jpeg, 'base64').subarray(0, 2).toString('hex'),
    },
  }
}
