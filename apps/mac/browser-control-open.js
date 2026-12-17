import { hostOf } from './browser-control-input.js'

const failureOf = (message) => ({ ok: false, message })

const MISSING_TAB = 'The new tab did not open'

export const createOpenCall =
  ({ panes, openTab, takenOver, perform, settle, startOf, awaitTarget }) =>
  async ({ sessionId, input, call, onStarted }) => {
    if (openTab === undefined) return failureOf('This Atlas build cannot open a browser tab')
    const taken = takenOver(sessionId)
    if (taken !== undefined) return failureOf(taken)
    const opened = await openTab({ sessionId, url: input.url, signal: call.signal })
    if (call.signal.aborted) return failureOf(call.reason ?? 'The browser action was cancelled')
    const tabId = opened?.tabId
    if (typeof tabId !== 'string' || tabId === '') {
      return failureOf(typeof opened?.problem === 'string' ? opened.problem : MISSING_TAB)
    }
    const appeared = await awaitTarget({ sessionId, tabId, signal: call.signal })
    if (call.signal.aborted) return failureOf(call.reason ?? 'The browser action was cancelled')
    if (!appeared) return failureOf(MISSING_TAB)
    const target = panes.targetOf({ sessionId, tabId })
    if (target === undefined) return failureOf(MISSING_TAB)
    const { webContents } = target.entry.pane.view
    const id = target.entry.id
    const host = hostOf(webContents)
    if (!startOf({ call, id, tabId, host, onStarted })) {
      return failureOf('The browser action was cancelled')
    }
    let outcome
    try {
      outcome = await perform({
        webContents,
        presented: target.presented === true,
        input,
        signal: call.signal,
      })
    } catch {
      outcome = undefined
    }
    return settle(call, outcome, { tabId, host: hostOf(webContents) || host })
  }
