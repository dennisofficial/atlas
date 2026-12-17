import { EBrowserActivityKind, type BrowserActivity } from './browser-activity'

export enum EPointerPhase {
  Live = 'live',
  Dimmed = 'dimmed',
  Leaving = 'leaving',
}

export type BrowserPointer = {
  id: string
  x: number
  y: number
  pulse: number
  phase: EPointerPhase
}

const samePosition = (args: {
  previous: BrowserPointer | null
  activity: BrowserActivity
}): { x: number; y: number } => ({
  x: args.activity.x ?? args.previous?.x ?? 0,
  y: args.activity.y ?? args.previous?.y ?? 0,
})

export function pointerOf(
  previous: BrowserPointer | null,
  activity: BrowserActivity,
): BrowserPointer | null {
  if (activity.kind === EBrowserActivityKind.Control) return activity.human ? null : previous
  if (activity.human) return null
  const held = previous?.id === activity.id ? previous : null
  if (activity.kind === EBrowserActivityKind.End) return previous
  if (activity.kind === EBrowserActivityKind.Hide) return held === null ? previous : null
  if (activity.kind === EBrowserActivityKind.Start) return held
  const { x, y } = samePosition({ previous: held, activity })
  const base = { id: activity.id, x, y, pulse: held?.pulse ?? 0 }
  if (activity.kind === EBrowserActivityKind.Click)
    return { ...base, pulse: base.pulse + 1, phase: EPointerPhase.Live }
  return { ...base, pulse: 0, phase: EPointerPhase.Live }
}

export const phaseAfter = (phase: EPointerPhase): EPointerPhase | null => {
  if (phase === EPointerPhase.Live) return EPointerPhase.Dimmed
  if (phase === EPointerPhase.Dimmed) return EPointerPhase.Leaving
  return null
}

export const POINTER_GLIDE_MS = 400
export const POINTER_DIM_MS = 2500
export const POINTER_HOLD_MS = 1500
export const POINTER_FADE_MS = 500
