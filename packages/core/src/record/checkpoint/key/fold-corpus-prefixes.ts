import type { RecordEventBody } from '../../event'
import { CORE_SAMPLES } from './core-samples'
import { RECORD_SAMPLES } from './record-samples'

type Bodies = readonly RecordEventBody[]

export const OPEN_TURN: Bodies = [
  RECORD_SAMPLES['input-posted'],
  RECORD_SAMPLES['turn-started'],
  { type: 'user-said', text: 'go', inboxId: 1 },
]

export const CALLED: Bodies = [...OPEN_TURN, CORE_SAMPLES['tool-called']]

export const DISPATCHED: Bodies = [...CALLED, CORE_SAMPLES['tool-dispatched']]

export const APPROVAL_ASKED: Bodies = [...DISPATCHED, CORE_SAMPLES['approval-requested']]

export const ANSWERED_CALL: Bodies = [...DISPATCHED, CORE_SAMPLES['tool-result']]

export const POSTED: Bodies = [RECORD_SAMPLES['input-posted']]

export const SPAWNED: Bodies = [...OPEN_TURN, CORE_SAMPLES['agent-spawned']]

export const COMMAND_POSTED: Bodies = [
  { ...RECORD_SAMPLES['input-posted'], kind: 'command:agent', message: undefined },
]

export const REWIND_POSTED: Bodies = [
  ...ANSWERED_CALL,
  RECORD_SAMPLES['turn-ended'],
  { ...RECORD_SAMPLES['input-posted'], inboxId: 2, kind: 'command:rewind', message: undefined },
]

export const SHELL_OPEN: Bodies = [...OPEN_TURN, CORE_SAMPLES['background-shell-started']]

export const SERVICE_OPEN: Bodies = [...OPEN_TURN, CORE_SAMPLES['service-started']]

export const SUBSCRIBED: Bodies = [...OPEN_TURN, CORE_SAMPLES['subscription-created']]

export const OPERATOR_ASKED: Bodies = [...OPEN_TURN, CORE_SAMPLES['operator-input-requested']]

export const RESIZING: Bodies = [...OPEN_TURN, CORE_SAMPLES['pod-resize-started']]

export const WAITING: Bodies = [...OPEN_TURN, CORE_SAMPLES['model-waiting']]

export const RUN_FAILED: Bodies = [...OPEN_TURN, CORE_SAMPLES['run-failed']]

export const WAKING: Bodies = [RECORD_SAMPLES['sandbox-wake-started']]

export const ATTEMPTING: Bodies = [RECORD_SAMPLES['workspace-attempt-started']]
