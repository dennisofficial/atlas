import { BrowserActionError, delay, throwIfCancelled } from './browser-action-page.js'
import { refTargetOf, resolveObjectOf, callOnRef } from './browser-cdp-refs.js'
import { frameStateOf } from './browser-cdp-frames.js'
import { oneLine } from './browser-line.js'

export const WAIT_DEFAULT_MS = 10_000

export const WAIT_CAP_MS = 30_000

const POLL_MS = 150

export function textPresent(text) {
  const root = document.body ?? document.documentElement
  if (root === null) return false
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node !== null) {
    const tag = node.parentElement?.tagName ?? ''
    if (
      tag !== 'SCRIPT' &&
      tag !== 'STYLE' &&
      tag !== 'NOSCRIPT' &&
      (node.nodeValue ?? '').includes(text)
    )
      return true
    node = walker.nextNode()
  }
  return false
}

const timeoutOf = (input) => {
  const ms = Number(input?.timeoutMs)
  if (Number.isFinite(ms) && ms > 0) return Math.min(Math.round(ms), WAIT_CAP_MS)
  return WAIT_DEFAULT_MS
}

const wantedOf = (input) => {
  if (typeof input?.text === 'string')
    return `text "${oneLine(input.text)}"${input.gone === true ? ' to leave' : ''}`
  if (typeof input?.ref === 'string') return `${input.ref} to leave`
  if (typeof input?.urlIncludes === 'string')
    return `a URL containing "${oneLine(input.urlIncludes)}"`
  return 'the page'
}

export const waitHeadOf = ({ input, ms }) => `Waited ${ms} ms for ${wantedOf(input)}.`

const contextsOf = async ({ frameState }) => {
  const contexts = []
  for (const frame of frameState.frames.values()) {
    try {
      const world = await frameState.cdp.send(
        'Page.createIsolatedWorld',
        { frameId: frame.frameId, worldName: 'atlas-wait' },
        frame.sessionId,
      )
      const contextId = world?.executionContextId
      if (Number.isFinite(Number(contextId)))
        contexts.push({ sessionId: frame.sessionId, contextId })
    } catch {}
  }
  return contexts
}

const textInFrameOf = async ({ frameState, context, text }) => {
  try {
    const answer = await frameState.cdp.send(
      'Runtime.evaluate',
      {
        expression: `(${textPresent.toString()})(${JSON.stringify(text)})`,
        returnByValue: true,
        contextId: context.contextId,
      },
      context.sessionId,
    )
    return answer?.result?.value === true
  } catch {
    return false
  }
}

const textPresentInPage = async ({ webContents, text }) => {
  const frameState = await frameStateOf({ webContents })
  const contexts = await contextsOf({ frameState })
  for (const context of contexts) {
    if (await textInFrameOf({ frameState, context, text })) return true
  }
  return false
}

const connectedOnRef = function () {
  return this !== null && this !== undefined && this.isConnected === true
}

const refGoneOf = async ({ webContents, ref }) => {
  let target
  try {
    target = await refTargetOf({ webContents, ref })
  } catch {
    return true
  }
  try {
    const objectId = await resolveObjectOf({
      frameState: target.frameState,
      record: target.record,
      sessionId: target.sessionId,
    })
    const connected = await callOnRef({
      frameState: target.frameState,
      objectId,
      declaration: connectedOnRef,
      sessionId: target.sessionId,
    })
    return connected !== true
  } catch {
    return true
  }
}

const urlIncludesOf = ({ webContents, text }) => {
  try {
    return String(webContents.getURL?.() ?? '').includes(text)
  } catch {
    return false
  }
}

const waitingOnOf = (input) => {
  if (typeof input?.text === 'string') {
    const gone = input.gone === true
    return async ({ webContents }) => {
      const present = await textPresentInPage({ webContents, text: input.text })
      return gone ? !present : present
    }
  }
  if (typeof input?.ref === 'string') {
    return async ({ webContents }) => await refGoneOf({ webContents, ref: input.ref })
  }
  if (typeof input?.urlIncludes === 'string') {
    return async ({ webContents }) => urlIncludesOf({ webContents, text: input.urlIncludes })
  }
  return undefined
}

export const waitAction = async ({ webContents, input, signal }) => {
  const budget = timeoutOf(input)
  const startedAt = Date.now()
  const check = waitingOnOf(input)
  if (check === undefined) {
    await delay(budget, signal)
    return { message: waitHeadOf({ input, ms: budget }) }
  }
  const deadline = startedAt + budget
  for (;;) {
    throwIfCancelled(signal)
    if (await check({ webContents })) {
      return { message: waitHeadOf({ input, ms: Date.now() - startedAt }) }
    }
    if (Date.now() >= deadline) {
      throw new BrowserActionError(`Timed out after ${budget} ms waiting for ${wantedOf(input)}.`)
    }
    await delay(POLL_MS, signal)
  }
}
