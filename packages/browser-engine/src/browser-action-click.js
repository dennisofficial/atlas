import { createGuard, destroyedOf } from './browser-action-page.js'
import {
  CLICK_LEAD_MS,
  announce,
  dispatchAt,
  leadDelay,
  movePointer,
  pointOf,
  sameSpot,
} from './browser-action-input.js'

const BUTTONS = new Set(['left', 'right', 'middle'])

const buttonOf = (input) => {
  const button = input?.button
  return typeof button === 'string' && BUTTONS.has(button) ? button : 'left'
}

const countOf = (input) => {
  const count = Number(input?.count)
  return Number.isInteger(count) && count >= 1 && count <= 3 ? count : 1
}

export const clickSettingsOf = (input) => ({ button: buttonOf(input), count: countOf(input) })

const verbOf = ({ button, count }) => {
  if (button === 'right') return 'Right-clicked'
  if (button === 'middle') return 'Middle-clicked'
  if (count === 2) return 'Double-clicked'
  if (count === 3) return 'Triple-clicked'
  return 'Clicked'
}

export const pressAt = async ({ page, point, button, count, guard }) => {
  let held = false
  try {
    for (let step = 1; step <= count; step += 1) {
      guard.check()
      await dispatchAt({
        page,
        type: 'mouseDown',
        point,
        extra: { button, clickCount: step },
      })
      held = true
      await dispatchAt({
        page,
        type: 'mouseUp',
        point,
        extra: { button, clickCount: step },
      })
      held = false
    }
  } finally {
    if (held && !destroyedOf(page)) {
      await dispatchAt({
        page,
        type: 'mouseUp',
        point,
        extra: { button, clickCount: count },
      })
    }
  }
}

export const clickAt = async ({ page, input, signal, onPointer, animate, aim }) => {
  const guard = createGuard({ page, signal })
  try {
    guard.check()
    const start = await pointOf({ page, x: input?.x, y: input?.y, signal, input })
    guard.check()
    await movePointer({ page, point: start, signal, onPointer, guard, animate })
    guard.check()
    announce({ onPointer, phase: 'click', point: start })
    await leadDelay({ ms: CLICK_LEAD_MS, animate, signal })
    guard.check()
    const point = aim === undefined ? start : await aim()
    guard.check()
    if (!sameSpot(point, start)) {
      announce({ onPointer, phase: 'move', point })
      await dispatchAt({ page, type: 'mouseMove', point })
      announce({ onPointer, phase: 'click', point })
    }
    await pressAt({ page, point, button: buttonOf(input), count: countOf(input), guard })
    return { message: `Clicked ${Math.round(point.x)}, ${Math.round(point.y)}`, point }
  } finally {
    guard.release()
  }
}

export const hoverAt = async ({ page, input, signal, onPointer, animate }) => {
  const guard = createGuard({ page, signal })
  try {
    guard.check()
    const point = await pointOf({ page, x: input?.x, y: input?.y, signal, input })
    guard.check()
    await movePointer({ page, point, signal, onPointer, guard, animate })
    guard.check()
    return { message: `Moved to ${Math.round(point.x)}, ${Math.round(point.y)}`, point }
  } finally {
    guard.release()
  }
}

export const clickHeadOf = ({ ref, describe, point, button, count }) => {
  const verb = verbOf({ button, count })
  const suffix = button !== 'left' && count > 1 ? (count === 2 ? ' twice' : ` ${count} times`) : ''
  if (ref === undefined) return `${verb} ${Math.round(point.x)}, ${Math.round(point.y)}${suffix}.`
  return `${verb} ${ref} (${describe})${suffix}.`
}
