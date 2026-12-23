import { app, BaseWindow } from 'electron'

import { openBrowserFixture } from './browser-action-pane.js'
import { startFixtureServers } from './browser-action-server.js'
import { refOf, sleep, valueOf } from './browser-action-support.js'

const STEP_MS = 8000

const COMPOSER = `(() => {
  const composer = document.createElement('textarea')
  composer.id = 'composer'
  document.body.append(composer)
  return true
})()`

const frameFieldOf = (message, title) =>
  refOf(message.slice(message.indexOf(`iframe "${title}"`)), 'textbox "Frame field" @(e\\d+)')

const run = async () => {
  const { server, cross, crossOrigin, port } = await startFixtureServers()
  const url = `http://127.0.0.1:${port}/app`
  const fixture = await openBrowserFixture(url)
  const { win, webContents, execute, openBackground, layers } = fixture
  const host = win.webContents
  await valueOf(host, COMPOSER)

  const focusComposer = async () => {
    app.focus({ steal: true })
    win.focus()
    host.focus()
    await valueOf(host, `document.getElementById('composer').focus()`)
    await sleep(150)
  }
  const ownerNow = async () => ({
    composer: host.isFocused(),
    page: webContents.isFocused(),
    typing: await valueOf(
      host,
      `document.hasFocus() && document.activeElement === document.getElementById('composer')`,
    ),
  })

  const steps = []
  const step = async (name, act) => {
    await focusComposer()
    const before = await ownerNow()
    const outcome = await Promise.race([
      act(),
      sleep(STEP_MS).then(() => ({ ok: false, message: 'timed out' })),
    ])
    await sleep(150)
    steps.push({
      name,
      before,
      after: await ownerNow(),
      ok: outcome?.ok,
      message: outcome?.message?.split('\n')[0],
    })
  }
  const pageValue = (id) => valueOf(webContents, `document.getElementById('${id}').value`)

  try {
    const snapshot = (await execute({ action: 'snapshot' })).message
    const email = refOf(snapshot, 'textbox "Email" @(e\\d+)')
    const values = {}

    await step('click a button', () =>
      execute({ action: 'click', ref: refOf(snapshot, 'button "Increment" @(e\\d+)') }),
    )
    await step('click a field', () => execute({ action: 'click', ref: email }))
    await step('type', () => execute({ action: 'type', text: 'hello' }))
    values.typed = await pageValue('field')
    await step('press a character', () => execute({ action: 'press', key: 'x' }))
    values.pressed = await pageValue('field')
    await step('press an editing chord', () => execute({ action: 'press', key: 'Meta+a' }))
    await step('press Backspace', () => execute({ action: 'press', key: 'Backspace' }))
    values.erased = await pageValue('field')
    await step('fill', () => execute({ action: 'fill', ref: email, text: 'a@b.co' }))
    values.filled = await pageValue('field')
    await step('fill with nothing', () => execute({ action: 'fill', ref: email, text: '' }))
    values.cleared = await pageValue('field')
    await step('press Enter', () => execute({ action: 'press', key: 'Enter' }))
    values.submits = await valueOf(webContents, 'window.submits')
    await step('press Tab', () => execute({ action: 'press', key: 'Tab' }))
    values.tabbedTo = await valueOf(webContents, 'document.activeElement.id')
    await step('press Escape', () => execute({ action: 'press', key: 'Escape' }))

    const framed = (await execute({ action: 'snapshot' })).message
    for (const title of ['Same frame', 'Cross frame']) {
      const ref = frameFieldOf(framed, title)
      await step(`fill in the ${title}`, () => execute({ action: 'fill', ref, text: 'words' }))
      await step(`type in the ${title}`, () => execute({ action: 'type', text: '!' }))
      await step(`press in the ${title}`, () => execute({ action: 'press', key: 'z' }))
      const last = await execute({ action: 'snapshot' })
      values[title] = last.message
        .slice(last.message.indexOf(`iframe "${title}"`))
        .match(/textbox "Frame field" @e\d+ value="([^"]*)"/)?.[1]
    }
    await step('type in the page after a frame', async () => {
      await execute({ action: 'fill', ref: email, text: 'back' })
      return execute({ action: 'type', text: '!' })
    })
    values.afterFrame = await pageValue('field')

    const overlayAfter = (act) => async () => {
      host.sendInputEvent({ type: 'keyDown', keyCode: 'k' })
      host.sendInputEvent({ type: 'keyUp', keyCode: 'k' })
      const outcome = await act()
      layers.setOverlay(true)
      await sleep(80)
      layers.setOverlay(false)
      return outcome
    }
    await step(
      'close an overlay after an agent click',
      overlayAfter(() => execute({ action: 'click', ref: email })),
    )
    await step(
      'close an overlay after an agent click in a frame',
      overlayAfter(() => execute({ action: 'click', ref: frameFieldOf(framed, 'Cross frame') })),
    )
    await step(
      'close an overlay after an agent key',
      overlayAfter(() => execute({ action: 'press', key: 'x' })),
    )
    await step('let the page call window.focus', () =>
      execute({ action: 'eval', script: 'window.focus()' }),
    )
    await step('open a popup from the page', () =>
      execute({ action: 'eval', script: `void window.open('/next')` }),
    )
    await step('open a tab in the background', async () => {
      await openBackground(url)
      return { ok: true }
    })
    await step('close a background tab', async () => {
      const opened = await openBackground(url)
      return execute({ action: 'close', tabId: opened.tabId })
    })
    await step('navigate', () => execute({ action: 'navigate', url: `${url}?again` }))

    const other = new BaseWindow({ width: 300, height: 200 })
    app.focus({ steal: true })
    other.focus()
    await sleep(300)
    const apart = { before: other.isFocused() }
    const again = refOf((await execute({ action: 'snapshot' })).message, 'textbox "Email" @(e\\d+)')
    await execute({ action: 'fill', ref: again, text: 'elsewhere' })
    await execute({ action: 'type', text: '!' })
    await execute({ action: 'press', key: 'x' })
    await sleep(200)
    apart.typed = other.isFocused()
    apart.value = await pageValue('field')
    layers.setOverlay(true)
    await sleep(200)
    layers.setOverlay(false)
    await sleep(200)
    apart.overlaid = other.isFocused()
    other.destroy()

    await focusComposer()
    webContents.focus()
    await sleep(150)
    const chosen = await ownerNow()
    await execute({ action: 'type', text: '?' })
    const kept = await ownerNow()

    await step('press Enter on a link to another site', async () => {
      await valueOf(
        webContents,
        `(() => {
          const link = document.getElementById('next')
          link.href = '${crossOrigin}/elsewhere'
          link.focus()
        })()`,
      )
      return execute({ action: 'press', key: 'Enter' })
    })
    values.landedOn = await valueOf(webContents, 'location.pathname')
    const landed = (await execute({ action: 'snapshot' })).message
    await step('fill on the other site', () =>
      execute({
        action: 'fill',
        ref: refOf(landed, 'textbox "Frame field" @(e\\d+)'),
        text: 'new process',
      }),
    )
    values.elsewhere = await pageValue('frame-field')
    return { steps, values, apart, chosen, kept }
  } finally {
    fixture.close()
    server.close()
    cross.close()
  }
}

const finish = (report) => {
  process.stdout.write(`RESULT ${JSON.stringify(report)}\n`)
  app.quit()
}

app
  .whenReady()
  .then(run)
  .then(finish)
  .catch((error) => finish({ error: String(error?.stack ?? error) }))
