import type { UiStreamOptions } from './ui-chunks'

/** One model step of one run: the position a message is named after. */
export type StepPosition = { runId: string; step: number }

export type StepTrackerData = {
  at: StepPosition | undefined
  said: boolean
  calls: number
  leading: boolean
  open: string[]
  ahead?: number | undefined
}

export type StepTracker = {
  /** The step the log or the live stream has reached: where new content lands. */
  at: StepPosition | undefined
  /** A row of this step drew a reply. */
  said: boolean
  /** How many calls of this step the log has placed. */
  calls: number
  /** The run opened on results, which belong to the step its first model output draws. */
  leading: boolean
  open: Set<string>
  /** How far the live step keys run ahead of the steps drawn: a step that left no row has no number. */
  ahead: number
}

/** A record row as the step derivation reads it, without the envelope it arrived in. */
export type StepRow = {
  type: string
  runId?: string | undefined
  callId?: unknown
  placeholder?: string | undefined
}

/** A live step marker or chunk as the derivation reads it. */
export type StepMark = { runId: string; step: number }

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
  ahead: 0,
})

export const dataOfSteps = (steps: StepTracker): StepTrackerData => ({
  at: steps.at,
  said: steps.said,
  calls: steps.calls,
  leading: steps.leading,
  open: [...steps.open],
  ahead: steps.ahead,
})

export const stepsOfData = (data: StepTrackerData | undefined): StepTracker => ({
  at: data?.at,
  said: data?.said ?? false,
  calls: data?.calls ?? 0,
  leading: data?.leading ?? false,
  open: new Set(data?.open ?? []),
  ahead: data?.ahead ?? 0,
})

export const isStepRow = (row: { type: string }): boolean => STEP_ROWS.has(row.type)

/** The id of the message that draws one step: the run's id, `#`, and the step's 0-based index. */
export const stepMessageIdOf = (position: StepPosition): string =>
  `${position.runId}#${String(position.step)}`

/** The message new content of one run lands on: the step it reached, or the run's step 0. */
export const messageIdOf = (args: {
  steps: StepTracker
  options: UiStreamOptions
  runId: string
}): string => {
  if (args.options.messagePer !== 'step') return args.runId
  const at = args.steps.at
  return stepMessageIdOf(at?.runId === args.runId ? at : { runId: args.runId, step: 0 })
}

const hasRows = (steps: StepTracker): boolean => steps.said || steps.calls > 0

const begin = (steps: StepTracker, position: StepPosition): void => {
  if (steps.at?.runId !== position.runId) steps.ahead = 0
  steps.at = position
  steps.said = false
  steps.calls = 0
  steps.leading = false
  steps.open.clear()
}

const callIdOf = (row: StepRow): string => (row.callId === undefined ? '' : String(row.callId))

/** Whether this row opens a new step, so the message before it has ended. */
export const beginsStep = (args: { steps: StepTracker; row: StepRow }): boolean => {
  const { steps, row } = args
  if (!isStepRow(row)) return false
  if (steps.at === undefined || steps.at.runId !== runIdOfRow(row)) return true
  if (steps.leading) return false
  if (row.type === 'assistant-said') return row.placeholder === undefined && hasRows(steps)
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

/**
 * Fold a live step key into the derivation and answer the step its content belongs to. A key past
 * the step the log reached begins the next one, so a stream whose marker was dropped still names
 * its message after its own step. A step that left no row — the model answered nothing — takes no
 * number: the key after it folds into the same step the log is waiting on.
 */
export const noteStepKey = (args: {
  steps: StepTracker
  runId: string
  step: number
}): StepPosition => {
  const { steps } = args
  const at = steps.at
  if (at === undefined || at.runId !== args.runId) {
    begin(steps, { runId: args.runId, step: 0 })
    steps.ahead = args.step
    return steps.at ?? { runId: args.runId, step: 0 }
  }
  if (args.step <= at.step + steps.ahead) return at
  if (hasRows(steps)) begin(steps, { runId: at.runId, step: at.step + 1 })
  const reached = steps.at ?? at
  steps.ahead = args.step - reached.step
  return reached
}

/**
 * Whether the log already holds the rows of the step a live event belongs to. Those rows draw the
 * step, so a sender that fell behind must not draw it again on the step the log has reached.
 */
export const isLateMark = (args: { steps: StepTracker; mark: StepMark }): boolean => {
  const { steps, mark } = args
  if (steps.at === undefined || steps.at.runId !== mark.runId) return false
  const reached = steps.at.step + steps.ahead
  return mark.step < reached || (mark.step === reached && hasRows(steps))
}

const copyOf = (steps: StepTracker): StepTracker => ({
  at: steps.at,
  said: steps.said,
  calls: steps.calls,
  leading: steps.leading,
  open: new Set(steps.open),
  ahead: steps.ahead,
})

/** The derivation after this row, without folding it in. */
export const stepsAfterRow = (args: { steps: StepTracker; row: StepRow }): StepTracker => {
  const next = copyOf(args.steps)
  advanceStep({ steps: next, row: args.row })
  return next
}

/** The derivation after this live key, without folding it in. */
export const stepsAfterKey = (args: { steps: StepTracker; mark: StepMark }): StepTracker => {
  const next = copyOf(args.steps)
  noteStepKey({ steps: next, runId: args.mark.runId, step: args.mark.step })
  return next
}
