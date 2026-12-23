import type { RecordEvent } from '@dltech/atlas-core'

import { runIdOfRow, stepMessageIdOf } from './step-tracker'
import type { ChatMetadata } from './chat-types'
import type { Draft, Projection } from './chat-rows-types'

const FAILED_TURN_TEXT = 'The turn failed.'

const boundsDraft = (args: { projection: Projection }): boolean =>
  args.projection.options.messagePer === 'step'

export const assistantDraftOf = (args: {
  projection: Projection
  id: string
  runId: string
}): Draft => {
  const last = args.projection.drafts.at(-1)
  const joins = last !== undefined && last.role === 'assistant'
  if (joins && (!boundsDraft(args) || last.id === args.id)) return last
  const draft: Draft = {
    id: args.id,
    role: 'assistant',
    metadata: undefined,
    items: [],
    runId: args.runId,
  }
  args.projection.drafts.push(draft)
  return draft
}

export const lastDraftOfRun = (args: {
  projection: Projection
  runId: string
}): Draft | undefined =>
  args.projection.drafts.findLast(
    (draft) => draft.role === 'assistant' && draft.runId === args.runId,
  )

export const draftIdOf = (args: { projection: Projection; row: RecordEvent }): string => {
  if (args.projection.options.messagePer !== 'step') return args.row.id
  const at = args.projection.steps.at
  return stepMessageIdOf(at ?? { runId: runIdOfRow(args.row), step: 0 })
}

/** The step's model spend, from whichever row of the step the log put it on. */
export const withUsage = (args: { projection: Projection; row: RecordEvent }): void => {
  const { projection, row } = args
  if (projection.options.messagePer !== 'step') return
  const usage = 'usage' in row ? row.usage : undefined
  if (typeof usage !== 'object' || usage === null) return
  const draft = assistantDraftOf({
    projection,
    id: draftIdOf({ projection, row }),
    runId: runIdOfRow(row),
  })
  draft.metadata = { ...draft.metadata, usage }
}

const turnMetadataOf = (args: {
  projection: Projection
  row: Extract<RecordEvent, { type: 'turn-ended' }>
}): ChatMetadata | undefined => {
  const { projection, row } = args
  if (row.outcome === 'failed')
    return {
      error: projection.failures.get(runIdOfRow(row)) ?? FAILED_TURN_TEXT,
    }
  if (row.outcome === 'stopped' || row.outcome === 'interrupted') return { interrupted: true }
  return undefined
}

/** Land a turn's outcome on its last step message, or on one of its own when it drew no step. */
export const handleTurnEnded = (args: {
  projection: Projection
  row: Extract<RecordEvent, { type: 'turn-ended' }>
}): void => {
  const { projection, row } = args
  if (projection.options.messagePer !== 'step') return
  const runId = runIdOfRow(row)
  const metadata = turnMetadataOf({ projection, row })
  if (metadata === undefined) return
  const draft =
    lastDraftOfRun({ projection, runId }) ??
    assistantDraftOf({
      projection,
      id: stepMessageIdOf(
        projection.steps.at?.runId === runId ? projection.steps.at : { runId, step: 0 },
      ),
      runId,
    })
  draft.metadata = { ...draft.metadata, ...metadata }
}
