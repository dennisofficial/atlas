import { clickAt, hoverAt, pressKey, scrollBy, typeText } from './browser-action-input.js'
import { inspectPage } from './browser-action-inspect.js'
import { navigateTo } from './browser-action-navigate.js'
import { BrowserActionError, destroyedOf, hostOf, throwIfCancelled } from './browser-action-page.js'
import { screenshotOf } from './browser-action-shot.js'

export const EBrowserAction = Object.freeze({
  Tabs: 'tabs',
  Inspect: 'inspect',
  Screenshot: 'screenshot',
  Navigate: 'navigate',
  Click: 'click',
  Hover: 'hover',
  Type: 'type',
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

const performOf = async ({ webContents, input, signal, onPointer }) => {
  switch (input?.action) {
    case EBrowserAction.Tabs:
      throw new BrowserActionError('Tabs is resolved by the bridge')
    case EBrowserAction.Inspect:
      return inspectPage({ webContents, signal })
    case EBrowserAction.Screenshot:
      return screenshotOf({ webContents, signal })
    case EBrowserAction.Navigate:
      return navigateTo({ webContents, input, signal })
    case EBrowserAction.Click:
      return clickAt({ webContents, input, signal, onPointer })
    case EBrowserAction.Hover:
      return hoverAt({ webContents, input, signal, onPointer })
    case EBrowserAction.Type:
      return typeText({ webContents, input, signal })
    case EBrowserAction.Press:
      return pressKey({ webContents, input, signal })
    case EBrowserAction.Scroll:
      return scrollBy({ webContents, input, signal, onPointer })
    default:
      throw new BrowserActionError('That browser action is not supported')
  }
}

export const runBrowserAction = async ({ webContents, input, signal, onPointer } = {}) => {
  if (destroyedOf(webContents)) {
    return { ok: false, message: 'The browser tab is not available' }
  }
  if (signal?.aborted === true) return { ok: false, message: 'Cancelled' }
  try {
    throwIfCancelled(signal)
    const outcome = await performOf({ webContents, input, signal, onPointer })
    const payload = typeof outcome === 'string' ? { message: outcome } : outcome
    return successOf({ webContents, ...payload })
  } catch (error) {
    if (error instanceof BrowserActionError) return { ok: false, message: error.message }
    return { ok: false, message: 'The browser action failed' }
  }
}
