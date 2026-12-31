import { BrowserActionError } from './browser-action-page.js'
import { axFrameOf } from './browser-cdp-ax.js'
import { frameStateOf } from './browser-cdp-frames.js'

export function atlasPageInfo() {
  return {
    title: document.title,
    url: location.href,
    scrollY: Math.round(window.scrollY),
    scrollMax: Math.round(Math.max(0, document.documentElement.scrollHeight - window.innerHeight)),
  }
}

const pageInfoOf = async ({ frameState }) => {
  const frame = frameState.frames.get(frameState.mainFrameId)
  try {
    const answer = await frameState.cdp.send(
      'Runtime.evaluate',
      { expression: `(${atlasPageInfo.toString()})()`, returnByValue: true },
      frame?.sessionId,
    )
    const value = answer?.result?.value
    if (value !== null && typeof value === 'object') {
      return {
        title: typeof value.title === 'string' ? value.title : '',
        url: typeof value.url === 'string' ? value.url : (frame?.url ?? ''),
        scrollY: Number.isFinite(Number(value.scrollY)) ? Number(value.scrollY) : 0,
        scrollMax: Number.isFinite(Number(value.scrollMax)) ? Number(value.scrollMax) : 0,
      }
    }
  } catch {
    return { title: '', url: frame?.url ?? '', scrollY: 0, scrollMax: 0 }
  }
  return { title: '', url: frame?.url ?? '', scrollY: 0, scrollMax: 0 }
}

export const snapshotDataOf = async ({ webContents, scoped, optionLimit }) => {
  try {
    const frameState = await frameStateOf({ webContents })
    if (frameState.mainFrameId === undefined)
      throw new BrowserActionError('The page could not be read')
    const frameId = scoped?.frameId ?? frameState.mainFrameId
    if (!frameState.frames.has(frameId)) return { missing: true }
    const built = await axFrameOf({
      frameState,
      frameId,
      scopedBackendNodeId: scoped?.backendNodeId,
      includeScan: scoped === undefined,
      optionLimit,
    })
    if (built.missing === true) {
      if (scoped === undefined) throw new BrowserActionError('The page could not be read')
      return { missing: true }
    }
    const page = await pageInfoOf({ frameState })
    return { items: built.items, ...page }
  } catch (error) {
    if (error instanceof BrowserActionError) throw error
    throw new BrowserActionError('The page could not be read')
  }
}
