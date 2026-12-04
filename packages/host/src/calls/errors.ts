import {
  EDaemonAnswer,
  ESandboxWakeFailure,
  interruptedByRestartMessage,
  recoverCall,
  type RecoverAction,
} from '@dltech/atlas-core'

export const SANDBOX_UNREACHABLE_GUIDANCE =
  "The sandbox did not answer, so more tool calls this turn will not help. Stop making sandbox tool calls, tell the operator what failed, and end your turn. The operator's next message wakes the sandbox again."

/** Why a wake failed, in the terms the transcript row and the pod panel both read. */
export type SandboxWakeFailure = {
  failure: ESandboxWakeFailure
  sandboxReason?: string | undefined
}

export class SandboxUnavailableError extends Error {
  wakeFailure?: SandboxWakeFailure | undefined

  constructor(reason: string) {
    super(`${reason}. Nothing ran. ${SANDBOX_UNREACHABLE_GUIDANCE}`)
    this.name = 'SandboxUnavailableError'
  }
}

export const sandboxWakeFailureOf = (error: unknown): SandboxWakeFailure | undefined =>
  error instanceof SandboxUnavailableError ? error.wakeFailure : undefined

export class FencedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FencedError'
  }
}

export class OpMismatchError extends Error {
  constructor(args: { key: string; expected: string; actual: string }) {
    super(
      `result for ${args.key} names op ${args.actual}, not the requested ${args.expected}: the replay diverged`,
    )
    this.name = 'OpMismatchError'
  }
}

export class ProtocolViolationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProtocolViolationError'
  }
}

export const isReadOnlyOp = (op: string): boolean => READ_ONLY_OPS.has(op)

const READ_ONLY_OPS = new Set([
  'stat',
  'readFile',
  'readBytes',
  'readTextForEdit',
  'readLink',
  'readDirectory',
  'glob',
  'grep',
])

export const resizeInterruptReason = (args: {
  vcpus: number
  memoryGb: number
  diskGb?: number | undefined
}): string =>
  args.diskGb === undefined
    ? `the pod is being resized to ${args.vcpus} vCPU / ${args.memoryGb} GB`
    : `the pod is restarting for a disk resize to ${args.diskGb} GB`

export const resizeInterruptedMessage = (args: { reason: string }): string =>
  `This call was interrupted because ${args.reason}. Try again now: the next call waits until the resize finishes.`

export type DaemonAnswer = EDaemonAnswer | 'unavailable'

export const actionForAnswer = (args: {
  op: string
  dispatchedBootId: string | undefined
  currentBootId: string | undefined
  answer: DaemonAnswer
}): RecoverAction =>
  args.currentBootId === undefined
    ? { type: 'wait' }
    : recoverCall({
        facts: {
          dispatched: true,
          dispatchedBootId: args.dispatchedBootId,
          resultRecorded: false,
          readOnly: isReadOnlyOp(args.op),
        },
        answer: args.answer,
        bootId: args.currentBootId,
        variant: { doneRuns: true },
      })

export const needsRun = (action: RecoverAction): boolean =>
  action.type === 'run' || action.type === 'rerun' || action.type === 'attach'

export const actionForLostCall = (args: {
  op: string
  dispatchedBootId: string
  currentBootId: string
}): { rerun: boolean } => {
  const action = recoverCall({
    facts: {
      dispatched: true,
      dispatchedBootId: args.dispatchedBootId,
      resultRecorded: false,
      readOnly: isReadOnlyOp(args.op),
    },
    answer: EDaemonAnswer.NeverSeen,
    bootId: args.currentBootId,
  })
  return { rerun: action.type === 'rerun' || action.type === 'run' }
}

export const callLostAcrossBoot = (args: {
  op: string
  dispatchedBootId: string | undefined
  currentBootId: string | undefined
}): boolean => {
  if (args.dispatchedBootId === undefined || args.currentBootId === undefined) return false
  if (args.dispatchedBootId === args.currentBootId) return false
  return !actionForLostCall({
    op: args.op,
    dispatchedBootId: args.dispatchedBootId,
    currentBootId: args.currentBootId,
  }).rerun
}

export const interruptedMessage = interruptedByRestartMessage

export class ReadyTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`the sandbox did not answer within ${Math.ceil(timeoutMs / 1000)}s`)
    this.name = 'ReadyTimeoutError'
  }
}
