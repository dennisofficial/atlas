import {
  clearText,
  clickAt,
  hoverAt,
  insertText,
  pressKey,
  scrollBy,
  typeText,
} from './browser-action-input.js'
import { navigateTo } from './browser-action-navigate.js'
import { openAction } from './browser-action-open.js'
import {
  BrowserActionError,
  delay,
  destroyedOf,
  hostOf,
  throwIfCancelled,
} from './browser-action-page.js'
import {
  focusRef,
  refPointOf,
  refValueOf,
  scrollRefIntoView,
  selectRefOption,
} from './browser-action-refs.js'
import { screenshotOf } from './browser-action-shot.js'
import {
  baselineOf,
  messageAfterAction,
  navigationWatch,
  newDocumentOf,
} from './browser-action-settle.js'
import { snapshotOf } from './browser-snapshot.js'

export const EBrowserAction = Object.freeze({
  Tabs: 'tabs',
  Open: 'open',
  Snapshot: 'snapshot',
  Inspect: 'inspect',
  Screenshot: 'screenshot',
  Navigate: 'navigate',
  Click: 'click',
  Hover: 'hover',
  Fill: 'fill',
  Type: 'type',
  Select: 'select',
  Press: 'press',
  Scroll: 'scroll',
})

const safeUrlOf = (webContents) => {
  try {
    return webContents.getURL?.() ?? ''
  } catch {
    return ''
  }
}

const successOf = ({ webContents, message, jpeg }) => {
  const result = { ok: true, message }
  const host = hostOf(safeUrlOf(webContents))
  if (host !== '') result.host = host
  if (typeof jpeg === 'string' && jpeg !== '') result.jpeg = jpeg
  return result
}

const refOf = (input) => {
  const ref = input?.ref
  if (typeof ref !== 'string' || ref.trim() === '') return undefined
  return ref.trim().replace(/^@/, '')
}

const pointOfRef = async ({ webContents, input, signal }) => {
  const ref = refOf(input)
  return ref === undefined ? undefined : await refPointOf({ webContents, ref, signal })
}

const targetInputOf = ({ input, point }) =>
  point === undefined ? input : { ...input, x: point.x, y: point.y, input: point.input }

const watched = async ({ webContents, run }) => {
  const watch = navigationWatch({ webContents })
  try {
    return await run(watch)
  } finally {
    watch.release()
  }
}

const clickAction = ({ webContents, input, signal, onPointer, animate }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const point = await pointOfRef({ webContents, input, signal })
      const ref = refOf(input)
      const aim =
        ref === undefined
          ? undefined
          : () => refPointOf({ webContents, ref, signal, keepScroll: true })
      const outcome = await clickAt({
        webContents,
        input: targetInputOf({ input, point }),
        signal,
        onPointer,
        animate,
        aim,
      })
      const head =
        point === undefined
          ? `Clicked ${Math.round(outcome.point.x)}, ${Math.round(outcome.point.y)}.`
          : `Clicked ${refOf(input)} (${point.describe}).`
      return { message: await messageAfterAction({ webContents, signal, head, before, watch }) }
    },
  })

const hoverAction = async ({ webContents, input, signal, onPointer, animate }) => {
  const point = await pointOfRef({ webContents, input, signal })
  const outcome = await hoverAt({
    webContents,
    input: targetInputOf({ input, point }),
    signal,
    onPointer,
    animate,
  })
  const head =
    point === undefined
      ? `Moved to ${Math.round(outcome.point.x)}, ${Math.round(outcome.point.y)}.`
      : `Hovered ${refOf(input)} (${point.describe}).`
  return { message: head }
}

const fillAction = ({ webContents, input, signal }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const ref = refOf(input)
      if (ref !== undefined) webContents.focus?.()
      const focus = await focusRef({ webContents, ref, signal, select: true })
      const text = typeof input?.text === 'string' ? input.text : ''
      if (text === '') await clearText({ webContents, input: focus.input })
      else await insertText({ webContents, text, input: focus.input })
      let field = await refValueOf({ webContents, ref, signal, limit: 40 })
      for (let attempt = 0; attempt < 10 && field.length !== text.length; attempt += 1) {
        await delay(20, signal)
        field = await refValueOf({ webContents, ref, signal, limit: 40 })
      }
      const head = field.password
        ? `Filled ${ref} (password, ${field.length} characters).`
        : `Filled ${ref}: value="${field.value}".`
      return { message: await messageAfterAction({ webContents, signal, head, before, watch }) }
    },
  })

const typeAction = ({ webContents, input, signal }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const head = await typeText({ webContents, input, signal })
      return {
        message: await messageAfterAction({
          webContents,
          signal,
          head: `${head}.`,
          before,
          watch,
        }),
      }
    },
  })

const selectAction = ({ webContents, input, signal }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const text = typeof input?.text === 'string' ? input.text : ''
      const ref = refOf(input)
      const chosen = await selectRefOption({ webContents, ref, text, signal })
      const head = `Selected "${chosen.label}" in ${ref}.`
      return { message: await messageAfterAction({ webContents, signal, head, before, watch }) }
    },
  })

const pressAction = ({ webContents, input, signal }) =>
  watched({
    webContents,
    run: async (watch) => {
      const before = await baselineOf({ webContents, signal })
      const head = await pressKey({ webContents, input, signal })
      return {
        message: await messageAfterAction({
          webContents,
          signal,
          head: `${head}.`,
          before,
          watch,
        }),
      }
    },
  })

const scrollAction = async ({ webContents, input, signal, onPointer, animate }) => {
  const ref = refOf(input)
  if (ref !== undefined) {
    const at = await scrollRefIntoView({ webContents, ref, signal })
    return { message: `Scrolled to ${at.y}.` }
  }
  const outcome = await scrollBy({ webContents, input, signal, onPointer, animate })
  return { message: outcome.message }
}

const navigateAction = async ({ webContents, input, signal }) => {
  await navigateTo({ webContents, input, signal })
  return { message: await newDocumentOf({ webContents, signal }) }
}

const performOf = async ({ webContents, input, signal, onPointer, animate }) => {
  switch (input?.action) {
    case EBrowserAction.Tabs:
      throw new BrowserActionError('Tabs is resolved by the bridge')
    case EBrowserAction.Snapshot:
    case EBrowserAction.Inspect:
      return snapshotOf({ webContents, input, signal })
    case EBrowserAction.Screenshot:
      return screenshotOf({ webContents, signal })
    case EBrowserAction.Navigate:
      return navigateAction({ webContents, input, signal })
    case EBrowserAction.Open:
      return openAction({ webContents, signal })
    case EBrowserAction.Click:
      return clickAction({ webContents, input, signal, onPointer, animate })
    case EBrowserAction.Hover:
      return hoverAction({ webContents, input, signal, onPointer, animate })
    case EBrowserAction.Fill:
      return fillAction({ webContents, input, signal })
    case EBrowserAction.Type:
      return typeAction({ webContents, input, signal })
    case EBrowserAction.Select:
      return selectAction({ webContents, input, signal })
    case EBrowserAction.Press:
      return pressAction({ webContents, input, signal })
    case EBrowserAction.Scroll:
      return scrollAction({ webContents, input, signal, onPointer, animate })
    default:
      throw new BrowserActionError('That browser action is not supported')
  }
}

export const runBrowserAction = async ({ webContents, input, signal, onPointer, animate } = {}) => {
  if (destroyedOf(webContents)) {
    return { ok: false, message: 'The browser tab is not available' }
  }
  if (signal?.aborted === true) return { ok: false, message: 'Cancelled' }
  try {
    throwIfCancelled(signal)
    const outcome = await performOf({ webContents, input, signal, onPointer, animate })
    const payload = typeof outcome === 'string' ? { message: outcome } : outcome
    return successOf({ webContents, ...payload })
  } catch (error) {
    if (error instanceof BrowserActionError) return { ok: false, message: error.message }
    return { ok: false, message: 'The browser action failed' }
  }
}
