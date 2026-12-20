import { BrowserActionError, createGuard } from './browser-action-page.js'
import { announce, dispatchAt, leadDelay, movePointer } from './browser-action-input.js'
import { dragInterceptOf } from './browser-cdp-drag.js'

const STEPS = 10

const sessionOf = (point) => point.input?.sessionId

const mixedFramesOf = ({ from, to }) => (sessionOf(from) ?? 'main') !== (sessionOf(to) ?? 'main')

const localOf = ({ from, to, progress }) => {
  if (from.input === undefined || to.input === undefined) return {}
  return {
    input: {
      sessionId: from.input.sessionId,
      x: from.input.x + (to.input.x - from.input.x) * progress,
      y: from.input.y + (to.input.y - from.input.y) * progress,
    },
  }
}

const pointBetween = ({ from, to, progress }) => ({
  x: from.x + (to.x - from.x) * progress,
  y: from.y + (to.y - from.y) * progress,
  ...localOf({ from, to, progress }),
})

export const dragPath = ({ from, to, steps = STEPS }) =>
  Array.from({ length: steps }, (_, index) =>
    pointBetween({ from, to, progress: (index + 1) / steps }),
  )

export const dragTo = async ({ webContents, from, to, signal, onPointer, animate }) => {
  if (mixedFramesOf({ from, to })) {
    throw new BrowserActionError('Drag between frames is not supported')
  }
  const guard = createGuard({ webContents, signal })
  const cancelPoint = to.input === undefined ? to : to.input
  let intercept
  try {
    guard.check()
    intercept = await dragInterceptOf({ webContents, sessionId: sessionOf(from) })
    const start = {
      x: from.x,
      y: from.y,
      ...(from.input === undefined ? {} : { input: from.input }),
    }
    await movePointer({ webContents, point: start, signal, onPointer, guard, animate })
    guard.check()
    announce({ onPointer, phase: 'click', point: start })
    await leadDelay({ ms: 40, animate, signal })
    guard.check()
    await dispatchAt({
      webContents,
      type: 'mouseDown',
      point: start,
      extra: { button: 'left', clickCount: 1 },
    })
    let held = true
    try {
      for (const point of dragPath({ from: start, to })) {
        guard.check()
        await dispatchAt({
          webContents,
          type: 'mouseMove',
          point,
          extra: { button: 'left', buttons: 1 },
        })
      }
      guard.check()
      await dispatchAt({
        webContents,
        type: 'mouseUp',
        point: to,
        extra: { button: 'left', clickCount: 1 },
      })
      held = false
    } finally {
      if (held)
        await dispatchAt({ webContents, type: 'mouseUp', point: to, extra: { button: 'left' } })
    }
    return { point: to }
  } finally {
    guard.release()
    if (intercept !== undefined) {
      await intercept.cancelAt(cancelPoint)
      await intercept.release()
    }
  }
}
