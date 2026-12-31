import { RECORD_ONLY_TYPES, type RecordEvent, type RecordEventType } from '../event'

export type SeqRef = { ref: number }

export const seqRefOf = (seq: number): SeqRef => ({ ref: seq })

export const isSeqRef = (value: unknown): value is SeqRef => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const keys = Object.keys(value)
  return keys.length === 1 && keys[0] === 'ref' && typeof (value as SeqRef).ref === 'number'
}

export type StepInput = { event: RecordEvent; visible: boolean; surviving: boolean }

export const HOLDER_STATE_TYPES: readonly RecordEventType[] = [
  ...RECORD_ONLY_TYPES,
  'tool-dispatched',
  'user-said',
  'agent-spawned',
  'agent-restarted',
  'agent-ended',
  'background-shell-started',
  'background-shell-ended',
  'service-started',
  'service-ended',
]

const HOLDER_STATE_TYPE_SET: ReadonlySet<RecordEventType> = new Set(HOLDER_STATE_TYPES)

export const isHolderStateType = (type: RecordEventType): boolean => HOLDER_STATE_TYPE_SET.has(type)

export const isCached = (input: StepInput): boolean =>
  input.visible || isHolderStateType(input.event.type)
