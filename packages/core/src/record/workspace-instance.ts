import type { RecordEvent } from './event'
import { setupInFlightOf } from './workspace-steps'

export type PreparedOn = { instanceId: string | undefined }

const lastPreparedOf = (
  events: readonly RecordEvent[],
): Extract<RecordEvent, { type: 'workspace-prepared' }> | undefined =>
  events.findLast(
    (event): event is Extract<RecordEvent, { type: 'workspace-prepared' }> =>
      event.type === 'workspace-prepared',
  )

export const preparedInstanceOf = (events: readonly RecordEvent[]): string | undefined =>
  lastPreparedOf(events)?.instanceId

export const preparedOnOf = (events: readonly RecordEvent[]): PreparedOn | undefined => {
  const prepared = lastPreparedOf(events)
  if (prepared === undefined || setupInFlightOf(events)) return undefined
  return { instanceId: prepared.instanceId }
}

export const reusesPreparedWorkspace = (args: {
  preparedOn: PreparedOn | undefined
  instanceId: string | undefined
}): boolean => {
  const { preparedOn, instanceId } = args
  if (preparedOn === undefined) return false
  if (preparedOn.instanceId === undefined) return true
  return preparedOn.instanceId === instanceId
}
