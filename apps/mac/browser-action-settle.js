import { BrowserActionError } from './browser-action-page.js'
import {
  CHANGE_CAP,
  changeOf,
  comparableOf,
  formatSnapshot,
  rememberSnapshot,
  visibleItemsOf,
} from './browser-snapshot.js'
import { foldedChangeOf } from './browser-snapshot-fold.js'
import { observeReportOf } from './browser-action-observe.js'
import { snapshotDataOf } from './browser-cdp-snapshot.js'
import { runInWorld } from './browser-action-world.js'
import { oneLine } from './browser-line.js'

export const NAVIGATION_WINDOW_MS = 300

export const LOAD_CAP_MS = 8000

const QUIET_MS = 100

const QUIET_CAP_MS = 2000

const STILL_LOADING = '(The page is still loading.)'

export const quietWhenSettled = ({ quietMs, capMs }) =>
  new Promise((resolve) => {
    let quiet
    let cap
    const finish = (value) => {
      observer.disconnect()
      clearTimeout(quiet)
      clearTimeout(cap)
      resolve({ quiet: value })
    }
    const observer = new MutationObserver(() => {
      clearTimeout(quiet)
      quiet = setTimeout(() => finish(true), quietMs)
    })
    quiet = setTimeout(() => finish(true), quietMs)
    cap = setTimeout(() => finish(false), capMs)
    observer.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    })
  })

const isMainFrameStart = (details) =>
  details?.isMainFrame !== false && details?.isSameDocument !== true

export const navigationWatch = ({ webContents }) => {
  let navigated = false
  const waits = new Set()
  const onStart = (details) => {
    if (!isMainFrameStart(details)) return
    navigated = true
    for (const settle of waits) settle()
    waits.clear()
  }
  if (typeof webContents.on === 'function') webContents.on('did-start-navigation', onStart)
  return {
    within: ({ ms, signal }) =>
      new Promise((resolve, reject) => {
        let done = false
        let timer
        const finish = (value, error) => {
          if (done) return
          done = true
          clearTimeout(timer)
          waits.delete(settle)
          signal?.removeEventListener?.('abort', onAbort)
          if (error === undefined) resolve(value)
          else reject(error)
        }
        const settle = () => finish(true)
        const onAbort = () => finish(false, new BrowserActionError('Cancelled'))
        if (navigated) {
          resolve(true)
          return
        }
        if (signal?.aborted === true) {
          finish(false, new BrowserActionError('Cancelled'))
          return
        }
        waits.add(settle)
        timer = setTimeout(() => finish(false), ms)
        signal?.addEventListener?.('abort', onAbort, { once: true })
      }),
    release: () => {
      waits.clear()
      webContents.removeListener?.('did-start-navigation', onStart)
    },
  }
}

export const waitForStopLoading = ({ webContents, signal, capMs = LOAD_CAP_MS }) =>
  new Promise((resolve) => {
    if (typeof webContents.isLoading === 'function' && webContents.isLoading() === false) {
      resolve(false)
      return
    }
    if (typeof webContents.on !== 'function') {
      resolve(false)
      return
    }
    let done = false
    let timer
    const onStop = () => finish(false)
    const onAbort = () => finish(true)
    const finish = (value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      webContents.removeListener?.('did-stop-loading', onStop)
      signal?.removeEventListener?.('abort', onAbort)
      resolve(value)
    }
    if (signal?.aborted === true) {
      finish(true)
      return
    }
    webContents.on('did-stop-loading', onStop)
    timer = setTimeout(() => finish(true), capMs)
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })

const domQuietOf = async ({ webContents, signal }) => {
  try {
    const outcome = await runInWorld({
      webContents,
      fn: quietWhenSettled,
      args: [{ quietMs: QUIET_MS, capMs: QUIET_CAP_MS }],
      signal,
    })
    return outcome !== null && typeof outcome === 'object' && outcome.quiet === true
  } catch {
    if (signal?.aborted === true) throw new BrowserActionError('Cancelled')
    return false
  }
}

export const settleAfterAction = async ({ webContents, signal, watch }) => {
  const quiet = domQuietOf({ webContents, signal })
  quiet.catch(() => undefined)
  const navigated = await watch.within({ ms: NAVIGATION_WINDOW_MS, signal })
  if (navigated) {
    const stillLoading = await waitForStopLoading({ webContents, signal })
    return { newDocument: true, stillLoading }
  }
  const settled = await quiet
  return { newDocument: false, stillLoading: settled === false }
}

const urlOf = (webContents) => {
  try {
    return webContents.getURL?.() ?? ''
  } catch {
    return ''
  }
}

const isBlank = (data) =>
  data === null ||
  typeof data !== 'object' ||
  !Array.isArray(data.items) ||
  visibleItemsOf({ items: data.items, full: false }).length === 0

export const newDocumentOf = async ({ webContents, signal }) => {
  let data = await snapshotDataOf({ webContents })
  if (isBlank(data) && (await domQuietOf({ webContents, signal })))
    data = await snapshotDataOf({ webContents })
  await rememberSnapshot({ webContents, data, signal })
  const title = oneLine(
    data !== null && typeof data.title === 'string' && data.title !== ''
      ? data.title
      : urlOf(webContents),
  )
  const url =
    data !== null && typeof data.url === 'string' && data.url !== '' ? data.url : urlOf(webContents)
  return `Now on ${title} — ${oneLine(url)}\n${formatSnapshot({ data, full: false, cap: CHANGE_CAP, header: false })}`
}

const routeLineOf = ({ before, after }) => {
  if (before.url !== after.url) return `URL: ${after.url}`
  if (before.title !== after.title) return `Page: ${after.title}`
  return undefined
}

const settledMessageOf = async ({ webContents, signal, head, before, watch }) => {
  let settled
  try {
    settled = await settleAfterAction({ webContents, signal, watch })
  } catch (error) {
    if (signal?.aborted === true) throw error
    return head
  }
  if (settled.newDocument) return `${head}\n${await newDocumentOf({ webContents, signal })}`
  if (before === undefined) return settled.stillLoading ? `${head}\n${STILL_LOADING}` : head
  let after
  try {
    const data = await snapshotDataOf({ webContents })
    after = comparableOf(data)
    await rememberSnapshot({ webContents, data, signal })
  } catch {
    return settled.stillLoading ? `${head}\n${STILL_LOADING}` : head
  }
  const change = changeOf({ before: before.lines, after: after.lines })
  const parts = [head]
  const route = routeLineOf({ before, after })
  if (route !== undefined) parts.push(route)
  if (change.kind !== 'fallback') {
    parts.push(change.text)
  } else {
    const data = await snapshotDataOf({ webContents })
    parts.push(change.text, foldedChangeOf({ data, before: before.lines }))
  }
  if (settled.stillLoading) parts.push(STILL_LOADING)
  return parts.join('\n')
}

export const withLines = ({ message, lines }) =>
  lines.length === 0 ? message : `${message}\n${lines.join('\n')}`

export const withObserved = ({ webContents, observe, dialogLines = [], message }) =>
  withLines({ message, lines: observeReportOf({ webContents, observe, dialogLines }) })

export const messageAfterAction = async ({
  webContents,
  signal,
  head,
  before,
  watch,
  observe,
  dialogLines,
}) => {
  let message
  try {
    message = await settledMessageOf({ webContents, signal, head, before, watch })
  } catch (error) {
    if (signal?.aborted === true) throw error
    message = head
  }
  return withObserved({ webContents, observe, dialogLines, message })
}
