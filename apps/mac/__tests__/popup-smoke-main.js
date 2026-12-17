import { createServer } from 'node:http'

import { app, BaseWindow, View, WebContentsView } from 'electron'

import { paneWebPreferences } from '../browser-runtime.js'
import { partitionOfProfile } from '../pane-profile.js'
import { createPaneView } from '../pane-create.js'
import { createPaneRegistry } from '../panes.js'
import { createWindowLayers } from '../window-layers.js'

const PANE = 'pane:s1:tab-1'
const SLOT = { x: 60, y: 60, width: 900, height: 600 }
const TIMEOUT = 20_000
const SETTLE = 400

const OPENER_PAGE = `<!doctype html><body><h1 id="opener">opener</h1><script>
window.postBody = () => {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = '/echo'
  form.target = 'posted-target'
  const field = document.createElement('input')
  field.name = 'q'
  field.value = 'posted-by-form'
  form.appendChild(field)
  document.body.appendChild(form)
  form.submit()
}
</script></body>`

const SCRIPT_OPEN = `(() => {
  window.child = window.open('about:blank', 'scripted')
  window.child.document.write('<h1 id="marker">scripted document</h1>')
  window.child.document.close()
  return window.child.document.getElementById('marker').textContent
})()`

const server = createServer((request, response) => {
  if (request.method === 'POST') {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString()
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end(`<!doctype html><body><pre id="echo">${body}</pre></body>`)
    })
    return
  }
  response.writeHead(200, { 'content-type': 'text/html' })
  response.end(OPENER_PAGE)
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(label, read, until) {
  for (let waited = 0; waited < TIMEOUT; waited += 50) {
    const value = await Promise.resolve()
      .then(read)
      .catch(() => undefined)
    if (until(value)) return value
    await sleep(50)
  }
  throw new Error(`timed out waiting for ${label}`)
}

const listen = () =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))

const note = (step) => process.stdout.write(`STEP ${step}\n`)

const makePane = ({ options, win, partition }) =>
  createPaneView({
    win: () => win,
    partition,
    webPreferences: paneWebPreferences({ options, partition }),
    webContents: options?.webContents,
  })

async function run() {
  await app.whenReady()
  note('ready')
  const port = await listen()
  const origin = `http://127.0.0.1:${port}`
  const win = new BaseWindow({ width: 1280, height: 820, show: true })
  const host = new WebContentsView({ webPreferences: { contextIsolation: true } })
  win.contentView.addChildView(host)
  const bounds = win.getContentBounds()
  host.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height })
  await host.webContents.loadURL('about:blank')
  note('host loaded')

  const made = new Map()
  const events = []
  const profileId = '3f7c1a0e-9b2d-4c5f-8a61-2de4c7b09f13'
  const paneFor = ({ id, options, profileId }) => {
    const pane = makePane({ options, win, partition: partitionOfProfile(profileId) })
    made.set(id, pane)
    return pane
  }
  const layers = createWindowLayers({ win, View })
  const panes = createPaneRegistry({
    create: paneFor,
    createPopup: paneFor,
    release: ({ view }) => {
      if (!view.webContents.isDestroyed()) view.webContents.close()
    },
    emit: (event) => events.push(event),
  })
  panes.attach({ win, layers })

  panes.apply({ kind: 'show', profileId, id: PANE, url: `${origin}/opener`, rect: SLOT })
  note('opener shown')
  const opener = made.get(PANE).view.webContents
  void opener.executeJavaScript(SCRIPT_OPEN, true).catch((error) => note(`open failed ${error}`))
  note('popup scripted')
  const opened = await waitFor(
    'the scripted popup',
    () => events.find((event) => event.kind === 'popup'),
    (event) => event !== undefined,
  )
  const popup = made.get(opened.id).view.webContents
  const popupSession = popup.session
  const sharedProfile = popupSession === opener.session
  note('popup adopted')
  const marker = () =>
    popup.executeJavaScript('document.getElementById("marker")?.textContent ?? ""')
  const scripted = await waitFor(
    'the scripted document',
    marker,
    (value) => value === 'scripted document',
  )

  panes.apply({ kind: 'show', profileId, id: opened.id, url: opened.url, rect: SLOT })
  note('popup shown')
  await sleep(SETTLE)
  const afterShow = await marker()
  const throughOpener = await opener.executeJavaScript(
    'window.child.document.getElementById("marker")?.textContent ?? ""',
  )

  await opener.executeJavaScript('window.postBody()')
  note('post submitted')
  const posted = await waitFor(
    'the posted popup',
    () => events.filter((event) => event.kind === 'popup').at(-1),
    (event) => event !== undefined && event.id !== opened.id,
  )
  const postedBody = await waitFor(
    'the submitted body',
    () => made.get(posted.id).view.webContents.executeJavaScript('document.body.textContent'),
    (value) => typeof value === 'string' && value.includes('posted-by-form'),
  )

  popup.close()
  note('popup closed')
  const closedTimes = await waitFor(
    'the closed event',
    () => events.filter((event) => event.kind === 'closed' && event.id === opened.id).length,
    (count) => count >= 1,
  )
  await sleep(SETTLE)
  const closed = events.filter((event) => event.kind === 'closed' && event.id === opened.id).length
  const openerAlive = !opener.isDestroyed()
  const openerMarker = await opener
    .executeJavaScript('window.child.document.getElementById("marker")?.textContent ?? ""')
    .catch((error) => `gone: ${error.message}`)

  panes.apply({ kind: 'show', id: PANE, url: `${origin}/opener`, rect: SLOT })
  const isolated = made.get(PANE).view.webContents.session !== popupSession
  panes.destroy()
  layers.destroy()
  server.close()
  win.destroy()

  return {
    sharedProfile,
    isolated,
    scripted,
    afterShow,
    throughOpener,
    postedBody,
    closedTimes,
    closed,
    openerAlive,
    openerMarker,
    loads: events.filter((event) => event.id === opened.id && event.kind === 'state').length,
  }
}

app.disableHardwareAcceleration()

run()
  .then((result) => {
    process.stdout.write(`RESULT ${JSON.stringify(result)}\n`)
    app.exit(0)
  })
  .catch((error) => {
    process.stdout.write(`RESULT ${JSON.stringify({ error: String(error?.stack ?? error) })}\n`)
    app.exit(1)
  })
