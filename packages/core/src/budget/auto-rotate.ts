import { contextPressure } from '../models/pressure'

export const AUTO_ROTATE_OFF = 0

export enum EAutoRotate {
  Hold = 'hold',
  AtTurnEnd = 'at-turn-end',
  BeforeStep = 'before-step',
}

const pressurised = (args: {
  used: number | null
  window: number | null
  atPercent: number
}): boolean => {
  const { used, window, atPercent } = args
  if (atPercent <= AUTO_ROTATE_OFF) return false
  if (used === null || window === null || window <= 0) return false
  return contextPressure({ used, window }).percent >= atPercent
}

export function autoRotateAfterTurn(args: {
  used: number | null
  window: number | null
  atPercent: number
}): EAutoRotate {
  return pressurised(args) ? EAutoRotate.AtTurnEnd : EAutoRotate.Hold
}

export function autoRotateBeforeStep(args: {
  projected: number | null
  window: number | null
  atPercent: number
}): EAutoRotate {
  return pressurised({ used: args.projected, window: args.window, atPercent: args.atPercent })
    ? EAutoRotate.BeforeStep
    : EAutoRotate.Hold
}
