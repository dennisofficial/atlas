import type { TurnOutcome } from '@dltech/atlas-agent'
import type { z } from 'zod'

export enum EStopReason {
  MaxSteps = 'max-steps',
  MaxCost = 'max-cost',
  Timeout = 'timeout',
  StopWhen = 'stop-when',
}

export type StopReason = `${EStopReason}`

/** What the controls know when `stopWhen` runs: after a step starts, and after its tools settle. */
export type ControlState = {
  steps: number
  costUsd: number | undefined
  elapsedMs: number
}

export type ControlOptions<T> = {
  /** The shape of the turn's final reply. The reply is parsed and validated, never trusted raw. */
  output?: z.ZodType<T> | undefined
  /** Stop after this many model steps in the turn. */
  maxSteps?: number | undefined
  /** Stop once the turn's reported spend reaches this many dollars. */
  maxCostUsd?: number | undefined
  /** Stop once the turn has run this long. */
  timeoutMs?: number | undefined
  /** Stop when this returns true at a step boundary. */
  stopWhen?: ((state: ControlState) => boolean) | undefined
}

export type ControlResult<T = unknown> = TurnOutcome & {
  text: string | undefined
  output?: T | undefined
  stopReason?: StopReason | undefined
}

const wholeAtLeastOne = ({ name, value }: { name: string; value: number }): void => {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a whole number of at least 1, received ${value}`)
  }
}

const dollars = ({ name, value }: { name: string; value: number }): void => {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite dollar amount of at least 0, received ${value}`)
  }
}

const milliseconds = ({ name, value }: { name: string; value: number }): void => {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a whole number of milliseconds, received ${value}`)
  }
}

export const checkedOptions = <T>(options: ControlOptions<T>): ControlOptions<T> => {
  const { maxSteps, maxCostUsd, timeoutMs } = options
  if (maxSteps !== undefined) wholeAtLeastOne({ name: 'maxSteps', value: maxSteps })
  if (maxCostUsd !== undefined) dollars({ name: 'maxCostUsd', value: maxCostUsd })
  if (timeoutMs !== undefined) milliseconds({ name: 'timeoutMs', value: timeoutMs })
  return options
}
