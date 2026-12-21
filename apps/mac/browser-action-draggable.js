import { runInWorld } from './browser-action-world.js'
import { callOnRef, refTargetOf, resolveObjectOf } from './browser-cdp-refs.js'

const atlasDraggable = function () {
  const holder = this.closest?.('[draggable="true"]')
  return this.draggable === true || (holder !== null && holder !== undefined)
}

const atlasDraggableAt = ({ x, y }) => {
  const target = document.elementFromPoint(x, y)
  if (target === null) return false
  return target.draggable === true || target.closest('[draggable="true"]') !== null
}

export const draggableRefOf = async ({ webContents, ref }) => {
  try {
    const { record, frameState, sessionId } = await refTargetOf({ webContents, ref })
    const objectId = await resolveObjectOf({ frameState, record, sessionId })
    const answer = await callOnRef({
      frameState,
      objectId,
      declaration: atlasDraggable,
      sessionId,
    })
    return answer === true
  } catch {
    return false
  }
}

export const draggablePointOf = async ({ webContents, point, signal }) => {
  if (point.input !== undefined) return false
  const answer = await runInWorld({
    webContents,
    fn: atlasDraggableAt,
    args: [{ x: Math.round(point.x), y: Math.round(point.y) }],
    signal,
  })
  return answer === true
}
