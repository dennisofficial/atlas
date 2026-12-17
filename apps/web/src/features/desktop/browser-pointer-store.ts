import type { BrowserActivity } from './browser-activity'
import {
  EPointerPhase,
  POINTER_DIM_MS,
  POINTER_FADE_MS,
  POINTER_HOLD_MS,
  pointerOf,
  phaseAfter,
  type BrowserPointer,
} from './browser-pointer'

let pointer: BrowserPointer | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

const delayOf = (phase: EPointerPhase): number => {
  if (phase === EPointerPhase.Live) return POINTER_DIM_MS
  if (phase === EPointerPhase.Dimmed) return POINTER_HOLD_MS
  return POINTER_FADE_MS
}

const samePointer = (left: BrowserPointer | null, right: BrowserPointer | null): boolean => {
  if (left === null || right === null) return left === right
  return (
    left.id === right.id &&
    left.x === right.x &&
    left.y === right.y &&
    left.pulse === right.pulse &&
    left.phase === right.phase
  )
}

const schedule = () => {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  if (pointer === null) return
  const current = pointer
  timer = setTimeout(() => {
    timer = undefined
    const next = phaseAfter(current.phase)
    publish(next === null ? null : { ...current, phase: next })
  }, delayOf(current.phase))
}

const publish = (next: BrowserPointer | null) => {
  if (samePointer(pointer, next)) return
  pointer = next
  schedule()
  for (const listener of [...listeners]) listener()
}

export const currentPointer = (): BrowserPointer | null => pointer

export function subscribePointer(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function applyBrowserActivity(activity: BrowserActivity): void {
  publish(pointerOf(pointer, activity))
}

export function resetBrowserPointer(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  pointer = null
  for (const listener of [...listeners]) listener()
}
