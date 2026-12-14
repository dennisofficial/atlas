import { sleep } from './os-driver.js'
import { assert, clickVisible } from './shortcut-scenario-support.js'

const THREADS = '/threads'
const SESSION = '/sessions/s1'
const NESTED = '/sessions/s1/threads/t1'

const readRoute = (win) => win.webContents.executeJavaScript('window.__appHistoryRoute ?? null')
const readSession = (win) => win.webContents.executeJavaScript('window.__appHistorySession ?? null')
const readCounters = (win) =>
  win.webContents.executeJavaScript('window.__appHistoryCounters ?? null')

const pathOf = (url) => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

const waitFor = async ({ read, accept, message, timeout = 20_000 }) => {
  const started = Date.now()
  let last
  while (Date.now() - started < timeout) {
    last = await read()
    if (accept(last)) return last
    await sleep(100)
  }
  throw new Error(`timed out: ${message}\nlast: ${JSON.stringify(last)}`)
}

const waitRoute = ({ win, path, message }) =>
  waitFor({ read: () => readRoute(win), accept: (route) => route?.path === path, message })

const waitSession = ({ win, accept, message }) =>
  waitFor({ read: () => readSession(win), accept, message })

const waitGuest = ({ page, path, message }) =>
  waitFor({ read: () => page.getURL(), accept: (url) => pathOf(url) === path, message })

const focusHost = async ({ win, probe, input, selector, label }) => {
  const rect = await probe.rectOf(selector)
  assert(rect !== null, `missing ${label}`)
  await clickVisible({ input, rect, bounds: win.getContentBounds(), label })
  await waitFor({
    read: () => win.webContents.isFocused() === true,
    accept: (focused) => focused,
    message: `the host never took keyboard focus from ${label}`,
  })
  return rect
}

export async function proveAppHistory({ probe, input, origin, win }) {
  const start = await waitFor({
    read: () => readRoute(win),
    accept: (route) => route?.path === THREADS,
    message: 'the threads home never rendered',
  })

  const sessionLink = await probe.rectOf('#session-link')
  await clickVisible({
    input,
    rect: sessionLink,
    bounds: win.getContentBounds(),
    label: 'the session link',
  })
  const opened = await waitRoute({
    win,
    path: SESSION,
    message: 'the session link did not push /sessions/s1',
  })
  assert(
    opened.historyLength === start.historyLength + 1,
    `entering the session changed history from ${start.historyLength} to ${opened.historyLength}`,
  )
  await waitSession({
    win,
    accept: (state) => state !== null && state.tab === 'files' && state.collapsed === false,
    message: 'the tools panel never opened on the session',
  })

  await focusHost({
    win,
    probe,
    input,
    selector: '#fixture-transcript',
    label: 'the session transcript',
  })

  await input.chord({ key: 'w' })
  const afterFile = await waitSession({
    win,
    accept: (state) => state?.fileOpen === false,
    message: 'the first CmdW did not close the open file',
  })
  const routeAfterFile = await readRoute(win)
  assert(
    afterFile.tab === 'files' && afterFile.collapsed === false,
    `the first CmdW left tab ${afterFile.tab} and collapsed ${afterFile.collapsed}`,
  )
  assert(
    routeAfterFile.path === SESSION,
    `the first CmdW moved the route to ${routeAfterFile.path}`,
  )

  await input.chord({ key: 'w' })
  const afterDetails = await waitSession({
    win,
    accept: (state) =>
      state?.collapsed === true && state?.tab === 'details' && state?.detailsOpen === true,
    message: 'the second CmdW did not collapse the panel onto details',
  })
  assert((await readRoute(win)).path === SESSION, 'the second CmdW deselected the session')
  assert(afterDetails.sheetOpen === true, 'the second CmdW did not show the panel as a sheet')

  await input.chord({ key: 'w' })
  const afterDeselect = await waitRoute({
    win,
    path: THREADS,
    message: 'the third CmdW did not deselect the session',
  })
  const counters = await readCounters(win)
  assert(counters.deselects === 1, `the ladder called deselect ${counters.deselects} times`)
  assert(counters.fileCloses === 1, `the ladder closed the file ${counters.fileCloses} times`)
  assert(
    afterDeselect.historyLength === routeAfterFile.historyLength + 1,
    `deselecting did not push one entry: file ${routeAfterFile.historyLength} deselect ${afterDeselect.historyLength}`,
  )
  assert(win.isVisible() === true, 'the close ladder hid the window')
  assert(win.isDestroyed() !== true, 'the close ladder destroyed the window')

  await focusHost({ win, probe, input, selector: '#composer', label: 'the threads composer' })
  const atThreads = await readRoute(win)
  await input.chord({ key: '[' })
  const keyboardBack = await waitRoute({
    win,
    path: SESSION,
    message: 'Cmd[ did not return to the session',
  })
  await input.chord({ key: ']' })
  const keyboardForward = await waitRoute({
    win,
    path: THREADS,
    message: 'Cmd] did not return to the threads home',
  })
  assert(
    keyboardBack.historyLength === atThreads.historyLength &&
      keyboardForward.historyLength === atThreads.historyLength,
    `keyboard history changed length from ${atThreads.historyLength}`,
  )

  await sleep(700)
  await clickVisible({
    input,
    rect: await probe.rectOf('#session-link'),
    bounds: win.getContentBounds(),
    label: 'the session link again',
  })
  const secondPush = await waitRoute({
    win,
    path: SESSION,
    message: 'the second session push never arrived',
  })
  assert(secondPush.path === SESSION, 'the second session push never arrived')
  await waitSession({
    win,
    accept: (state) => state !== null && state.tab === 'files' && state.collapsed === false,
    message: 'the reopened session panel never opened',
  })
  const nestedButton = await probe.rectOf('#fixture-open-nested')
  assert(nestedButton !== null, 'missing the nested thread link')
  await sleep(700)
  await clickVisible({
    input,
    rect: nestedButton,
    bounds: win.getContentBounds(),
    label: 'the nested thread link',
  })
  const nestedRoute = await waitRoute({
    win,
    path: NESTED,
    message: 'the nested route never pushed',
  })
  assert(nestedRoute.path === NESTED, 'the nested route never pushed')

  const transcript = await focusHost({
    win,
    probe,
    input,
    selector: '#fixture-transcript',
    label: 'the nested session transcript',
  })
  const beforeMouse = await readRoute(win)
  await input.mouseButton({ button: 'back', point: { x: transcript.cx, y: transcript.cy } })
  const mouseBack = await waitRoute({
    win,
    path: SESSION,
    message: 'physical mouse Back moved more than one app history entry',
  })
  assert(
    mouseBack.historyLength === beforeMouse.historyLength,
    `mouse Back changed history length from ${beforeMouse.historyLength} to ${mouseBack.historyLength}`,
  )
  await input.mouseButton({ button: 'forward', point: { x: transcript.cx, y: transcript.cy } })
  const mouseForward = await waitRoute({
    win,
    path: NESTED,
    message: 'physical mouse Forward did not return to the nested route',
  })
  assert(
    mouseForward.historyLength === beforeMouse.historyLength,
    `mouse Forward changed history length from ${beforeMouse.historyLength} to ${mouseForward.historyLength}`,
  )

  const guest = await waitFor({
    read: () => probe.pageOfPath('/a'),
    accept: (page) => page !== undefined,
    message: 'the session native page never loaded /a',
  })
  const link = await probe.pointAtPage({
    contents: guest,
    selector: '#link',
    bounds: () => win.getContentBounds(),
    input,
  })
  await input.click(link)
  await waitGuest({ page: guest, path: '/b', message: 'the guest link never reached /b' })
  const field = await probe.pointAtPage({
    contents: guest,
    selector: '#field',
    bounds: () => win.getContentBounds(),
    input,
  })
  await input.click(field)
  await waitFor({
    read: () => probe.pageState(guest),
    accept: (state) => state.focused === true,
    message: 'the guest field never took focus',
  })
  const appBeforeGuest = (await readRoute(win)).path
  await input.chord({ key: '[' })
  await waitGuest({
    page: guest,
    path: '/a',
    message: 'guest Cmd[ did not go back inside the page',
  })
  assert(
    (await readRoute(win)).path === appBeforeGuest,
    'guest Cmd[ changed the app route instead of the page history',
  )
  await input.chord({ key: ']' })
  await waitGuest({
    page: guest,
    path: '/b',
    message: 'guest Cmd] did not go forward inside the page',
  })

  const guestBefore = guest.getURL()
  const clicksBefore = (await probe.pageState(guest)).clicks
  await input.mouseButton({ button: 'back', point: { x: field.cx, y: field.cy } })
  await sleep(600)
  const guestAfter = guest.getURL()
  const clicksAfter = (await probe.pageState(guest)).clicks
  const appAfterGuest = (await readRoute(win)).path
  assert(
    appAfterGuest === appBeforeGuest,
    `mouse Back over the guest page changed the app route to ${appAfterGuest}`,
  )
  assert(win.isVisible() === true, 'guests or mouse navigation hid the window')

  return {
    origin,
    start,
    opened,
    ladder: {
      afterFile,
      routeAfterFile,
      afterDetails,
      afterDeselect,
      counters,
    },
    keyboard: { back: keyboardBack, forward: keyboardForward },
    mouse: { before: beforeMouse, back: mouseBack, forward: mouseForward },
    guest: {
      appBefore: appBeforeGuest,
      appAfter: appAfterGuest,
      before: guestBefore,
      after: guestAfter,
      clicksBefore,
      clicksAfter,
    },
    windowVisible: win.isVisible() === true,
  }
}
