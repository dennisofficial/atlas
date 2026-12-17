const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

const { app, View, webContents } = require('electron')

const COMPOSER_HTML = '<textarea id="message">typing draft</textarea>'
const PREVIEW_HTML = '<input id="field"><div>preview</div>'
const NAVIGATED_HTML = '<input id="field" autofocus><div>navigated preview</div>'
const PREVIEW_ID = 'preview'
const PARTITION = 'persist:focus-probe'
const RECT = { x: 960, y: 0, width: 960, height: 700 }
const DRAFT = 'typing draft'
const SELECTION = [2, 5]
const PROBE_TIMEOUT_MS = 40_000
const INPUT_ACK_MS = 2_000

const page = (html) => `data:text/html,${encodeURIComponent(html)}`
const RENDERER_FRAMES = `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`
const APP_ROOT = join(__dirname, '..', '..')

const failures = []

const check = ({ name, ok, detail }) => {
  console.log(`CHECK ${JSON.stringify({ name, ok, detail })}`)
  if (!ok) failures.push({ name, detail })
}

const once = ({ contents, event }) =>
  new Promise((resolve, reject) => {
    contents.once(event, resolve)
    contents.once('did-fail-load', (_event, code, description) =>
      reject(new Error(`${event} never came: ${code} ${description}`)),
    )
  })

const roundTrip = (contents) => contents.executeJavaScript('true')

const stateOf = ({ contents, script }) => contents.executeJavaScript(script)

const MAIN_STATE = `({
  focused: document.hasFocus(),
  active: document.activeElement === null ? null : document.activeElement.tagName,
  sameComposer: document.__composer !== undefined && document.activeElement === document.__composer,
  value: document.getElementById('message') === null ? null : document.getElementById('message').value,
  selection: document.getElementById('message') === null ? null : [document.getElementById('message').selectionStart, document.getElementById('message').selectionEnd],
})`

const PANE_STATE = `({
  focused: document.hasFocus(),
  active: document.activeElement === null ? null : document.activeElement.tagName,
  value: document.getElementById('field') === null ? null : document.getElementById('field').value,
})`

const armInput = (contents) =>
  contents.executeJavaScript(`(() => {
    const field = document.activeElement
    window.__inputAck = new Promise((resolve) => {
      const handleInput = (event) => {
        if (event.target === field) settle(true)
      }
      const settle = (delivered) => {
        document.removeEventListener('input', handleInput, true)
        clearTimeout(timer)
        resolve(delivered)
      }
      const timer = setTimeout(() => settle(false), ${INPUT_ACK_MS})
      document.addEventListener('input', handleInput, true)
    })
    return true
  })()`)

const typeInto = async ({ contents, keyCode }) => {
  await armInput(contents)
  contents.sendInputEvent({ type: 'keyDown', keyCode })
  contents.sendInputEvent({ type: 'char', keyCode })
  contents.sendInputEvent({ type: 'keyUp', keyCode })
  const delivered = await contents.executeJavaScript('window.__inputAck')
  if (!delivered) throw new Error(`keyCode ${keyCode} never reached the page`)
}

async function probe() {
  const { createAppWindow } = await import(pathToFileURL(join(APP_ROOT, 'app-window.js')).href)
  const { createWindowLayers } = await import(
    pathToFileURL(join(APP_ROOT, 'window-layers.js')).href
  )
  const { createPaneRegistry } = await import(pathToFileURL(join(APP_ROOT, 'panes.js')).href)
  const { createPaneView } = await import(pathToFileURL(join(APP_ROOT, 'pane-create.js')).href)
  const { paneWebPreferences } = await import(
    pathToFileURL(join(APP_ROOT, 'browser-runtime.js')).href
  )

  app.focus({ steal: true })
  const win = createAppWindow({
    width: 1920,
    height: 1080,
    webPreferences: { contextIsolation: true },
  })
  const layers = createWindowLayers({ win, View })
  const panes = new Map()
  const registry = createPaneRegistry({
    create: ({ id }) => {
      const pane = createPaneView({
        win: () => win,
        partition: PARTITION,
        webPreferences: paneWebPreferences(),
      })
      panes.set(id, pane)
      return pane
    },
    release: ({ view }) => {
      if (!view.webContents.isDestroyed()) view.webContents.close()
    },
  })
  registry.attach({ win, layers })
  const mainId = win.webContents.id

  const focusComposer = async () => {
    app.focus({ steal: true })
    win.focus()
    win.webContents.focus()
    await win.webContents.executeJavaScript(`(() => {
      const textarea = document.getElementById('message')
      document.__composer = textarea
      textarea.focus()
      textarea.setSelectionRange(${SELECTION[0]}, ${SELECTION[1]})
      return true
    })()`)
    await win.webContents.executeJavaScript(RENDERER_FRAMES)
  }

  try {
    await win.loadURL(page(COMPOSER_HTML))

    app.focus({ steal: true })
    win.focus()
    registry.apply({ kind: 'show', id: PREVIEW_ID, url: page(PREVIEW_HTML), rect: RECT })
    const preview = panes.get(PREVIEW_ID)
    await once({ contents: preview.view.webContents, event: 'did-finish-load' })
    await roundTrip(preview.view.webContents)

    preview.view.webContents.focus()
    await preview.view.webContents.executeJavaScript(
      `(() => { document.getElementById('field').focus(); return true })()`,
    )
    const focused = await stateOf({ contents: preview.view.webContents, script: PANE_STATE })
    await typeInto({ contents: preview.view.webContents, keyCode: 'K' })
    const focusedTyped = await stateOf({ contents: preview.view.webContents, script: PANE_STATE })
    check({
      name: 'an intentional focus on the visible preview moves keyboard ownership to it',
      ok: webContents.getFocusedWebContents()?.id === preview.view.webContents.id,
      detail: {
        focusedContents: webContents.getFocusedWebContents()?.id ?? null,
        paneContents: preview.view.webContents.id,
        mainId,
        pane: focused,
      },
    })
    check({
      name: 'typing after that intentional focus reaches the preview input',
      ok: (focusedTyped.value ?? '').includes('K'),
      detail: focusedTyped,
    })

    registry.apply({ kind: 'hide', id: PREVIEW_ID })
    await focusComposer()
    const before = {
      windowFocused: win.isFocused(),
      focusedContents: webContents.getFocusedWebContents()?.id ?? null,
      main: await stateOf({ contents: win.webContents, script: MAIN_STATE }),
      paneVisible: preview.cover.getVisible(),
    }
    check({
      name: 'the composer holds the keyboard before the hidden preview navigates',
      ok:
        before.windowFocused &&
        before.focusedContents === mainId &&
        before.main.focused &&
        before.main.active === 'TEXTAREA' &&
        before.paneVisible === false &&
        before.main.value === DRAFT,
      detail: before,
    })

    const loaded = once({ contents: preview.view.webContents, event: 'did-finish-load' })
    registry.apply({ kind: 'navigate', id: PREVIEW_ID, url: page(NAVIGATED_HTML) })
    await loaded
    await roundTrip(preview.view.webContents)
    await win.webContents.executeJavaScript(RENDERER_FRAMES)

    const after = {
      windowFocused: win.isFocused(),
      focusedContents: webContents.getFocusedWebContents()?.id ?? null,
      mainId,
      main: await stateOf({ contents: win.webContents, script: MAIN_STATE }),
      pane: await stateOf({ contents: preview.view.webContents, script: PANE_STATE }),
      paneVisible: preview.cover.getVisible(),
    }
    check({
      name: 'the window keeps focus while the hidden preview navigates',
      ok: after.windowFocused,
      detail: { windowFocused: after.windowFocused },
    })
    check({
      name: 'the composer still owns keyboard focus after the hidden navigation',
      ok: after.focusedContents === mainId && after.main.focused,
      detail: {
        focusedContents: after.focusedContents,
        mainId: after.mainId,
        mainFocused: after.main.focused,
        paneFocused: after.pane.focused,
      },
    })
    check({
      name: 'the composer keeps its draft, selection and the same textarea',
      ok:
        after.main.active === 'TEXTAREA' &&
        after.main.sameComposer &&
        after.main.value === DRAFT &&
        JSON.stringify(after.main.selection) === JSON.stringify(SELECTION),
      detail: after.main,
    })

    await typeInto({ contents: win.webContents, keyCode: 'Q' })
    const typed = await stateOf({ contents: win.webContents, script: MAIN_STATE })
    check({
      name: 'typing after the hidden navigation reaches the composer',
      ok: (typed.value ?? '').includes('Q') && typed.sameComposer,
      detail: typed,
    })
  } finally {
    registry.destroy()
    layers.destroy()
    win.destroy()
  }
}

const timer = setTimeout(() => {
  console.error('[pane-focus] the probe did not finish in time')
  process.exit(1)
}, PROBE_TIMEOUT_MS)
timer.unref()

app
  .whenReady()
  .then(probe)
  .catch((error) => {
    console.error('[pane-focus] the probe threw', error)
    failures.push({ name: 'probe', detail: String(error) })
  })
  .then(() => {
    console.log(`SUMMARY ${JSON.stringify({ ok: failures.length === 0, failures })}`)
    process.exit(failures.length === 0 ? 0 : 1)
  })
