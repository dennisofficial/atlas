import type { UiStreamOptions } from './ui-chunks'

/** One model step of one run: the position a message is named after. */
export type StepPosition = { runId: string; step: number }

export type StepTrackerData = {
  at: StepPosition | undefined
  said: boolean
  calls: number
  leading: boolean
  open: string[]
  pending: StepPosition | undefined
}

export type StepTracker = {
  at: StepPosition | undefined
  said: boolean
  calls: number
  /** The run opened on results, which belong to the step its first model output draws. */
  leading: boolean
  open: Set<string>
  pending: StepPosition | undefined
}

/** A record row as the step derivation reads it, without the envelope it arrived in. */
export type StepRow = {
  type: string
  runId?: string | undefined
  callId?: unknown
  placeholder?: string | undefined
}

const STEP_ROWS: ReadonlySet<string> = new Set([
  'assistant-said',
  'tool-called',
  'tool-result',
  'tool-denied',
  'approval-requested',
  'approval-answered',
])

export const runIdOfRow = (row: { runId?: unknown }): string =>
  typeof row.runId === 'string' ? row.runId : 'atlas'

export const emptyStepTracker = (): StepTracker => ({
  at: undefined,
  said: false,
  calls: 0,
  leading: false,
  open: new Set(),
  pending: undefined,
})

export const dataOfSteps = (steps: StepTracker): StepTrackerData => ({
  at: steps.at,
  said: steps.said,
  calls: steps.calls,
  leading: steps.leading,
  open: [...steps.open],
  pending: steps.pending,
})

export const stepsOfData = (data: StepTrackerData | undefined): StepTracker => ({
  at: data?.at,
  said: data?.said ?? false,
  calls: data?.calls ?? 0,
  leading: data?.leading ?? false,
  open: new Set(data?.open ?? []),
  pending: data?.pending,
})

export const isStepRow = (row: { type: string }): boolean => STEP_ROWS.has(row.type)

/** The id of the message that draws one step: the run's id, `#`, and the step's 0-based index. */
export const stepMessageIdOf = (position: StepPosition): string =>
  `${position.runId}#${String(position.step)}`

export const messageIdOf = (args: {
  steps: StepTracker
  options: UiStreamOptions
  runId: string
}): string => {
  if (args.options.messagePer !== 'step') return args.runId
  const position = args.steps.pending ?? args.steps.at
  return stepMessageIdOf(position?.runId === args.runId ? position : { runId: args.runId, step: 0 })
}

const begin = (steps: StepTracker, position: StepPosition): void => {
  steps.at = position
  steps.said = false
  steps.calls = 0
  steps.leading = false
  steps.open.clear()
  steps.pending = undefined
}

const callIdOf = (row: StepRow): string => (row.callId === undefined ? '' : String(row.callId))

/** Whether this row opens a new step, so the message before it has ended. */
export const beginsStep = (args: { steps: StepTracker; row: StepRow }): boolean => {
  const { steps, row } = args
  if (!isStepRow(row)) return false
  if (steps.at === undefined || steps.at.runId !== runIdOfRow(row)) return true
  if (steps.leading) return false
  if (row.type === 'assistant-said')
    return row.placeholder === undefined && (steps.said || steps.calls > 0)
  if (row.type === 'tool-called') return steps.open.size === 0 && steps.calls > 0
  return false
}

/**
 * Fold one record row into the step derivation. A step begins at a reply, or at a call that
 * follows the calls before it, so a step's reply and its calls share a message. Results that open
 * a run wait for the reply they answer, so a resumed turn keeps the numbering its live stream used.
 */
export const advanceStep = (args: {
  steps: StepTracker
  row: StepRow
}): StepPosition | undefined => {
  const { steps, row } = args
  if (!isStepRow(row)) return steps.at
  const runId = runIdOfRow(row)
  if (beginsStep(args))
    begin(steps, { runId, step: steps.at?.runId === runId ? steps.at.step + 1 : 0 })
  if (steps.at === undefined) begin(steps, { runId, step: 0 })
  if (row.type === 'assistant-said' && row.placeholder === undefined) {
    steps.said = true
    steps.leading = false
  }
  if (row.type === 'tool-called') {
    steps.calls += 1
    steps.leading = false
    steps.open.add(callIdOf(row))
  }
  if (row.type === 'tool-result' || row.type === 'tool-denied') {
    if (!steps.said && steps.calls === 0) steps.leading = true
    steps.open.delete(callIdOf(row))
  }
  return steps.at
}

/** A live step marker: the next chunk belongs to a step the log's rows have not reached yet. */
export const noteStepMarker = (args: { steps: StepTracker; runId: string }): StepPosition => {
  const { steps } = args
  const begun = steps.said || steps.calls > 0
  if (steps.at === undefined || steps.at.runId !== args.runId)
    begin(steps, { runId: args.runId, step: 0 })
  else if (begun) begin(steps, { runId: args.runId, step: steps.at.step + 1 })
  const position = steps.at ?? { runId: args.runId, step: 0 }
  steps.pending = position
  return position
}
