import {
  CallInterruptedError,
  EProcessOutcome,
  ProcessPort,
  type ProcessHandle,
  type ProcessOutcome,
  type SpawnCommand,
  type ThreadId,
} from '@dltech/atlas-core'
import {
  callFailureOf,
  ECallFailure,
  ECallStatus,
  EDaemonCapability,
  EExecOutcome,
  type ExecResult,
} from '@dltech/atlas-protocol'

import { nextKey, scopeAttachOnly } from '../call-scope'
import { DaemonUnreachableError } from '../errors'
import type { RemoteCalls } from '../remote-calls'

export const DEFAULT_SANDBOX_COMMANDS: Readonly<Record<string, string>> = {
  bash: 'bash',
  rg: 'rg',
  git: 'git',
}

const OOM_KILLED_EXIT_CODE = 137
const CANCELLED_EXIT_CODE = 130
const BACKGROUNDED_EXIT_CODE = 75

const exitedOutcomeOf = (result: ExecResult): ProcessOutcome => {
  if (result.outcome === EExecOutcome.OomKilled) {
    return { kind: EProcessOutcome.OomKilled, memory: result.memory }
  }
  if (result.outcome === EExecOutcome.Backgrounded && result.shellId !== undefined) {
    return { kind: EProcessOutcome.Backgrounded, shellId: result.shellId }
  }
  if (result.outcome === EExecOutcome.TimedOut) return { kind: EProcessOutcome.Exited, code: 124 }
  if (result.exitCode !== null) return { kind: EProcessOutcome.Exited, code: result.exitCode }
  if (result.outcome === EExecOutcome.Cancelled) {
    return { kind: EProcessOutcome.Exited, code: CANCELLED_EXIT_CODE }
  }
  return {
    kind: EProcessOutcome.Failed,
    code: ECallFailure.Internal,
    message: `the command ended without an exit code (${result.outcome})`,
  }
}

const failedOutcomeOf = (failure: { code: string; message: string }): ProcessOutcome => {
  if (failure.code === ECallFailure.Interrupted) {
    return { kind: EProcessOutcome.Interrupted, message: failure.message }
  }
  if (failure.code === ECallFailure.Cancelled) {
    return { kind: EProcessOutcome.Exited, code: CANCELLED_EXIT_CODE }
  }
  return { kind: EProcessOutcome.Failed, code: failure.code, message: failure.message }
}

const exitCodeOf = (outcome: ProcessOutcome): number => {
  if (outcome.kind === EProcessOutcome.Exited) return outcome.code
  if (outcome.kind === EProcessOutcome.OomKilled) return OOM_KILLED_EXIT_CODE
  if (outcome.kind === EProcessOutcome.Backgrounded) return BACKGROUNDED_EXIT_CODE
  if (outcome.kind === EProcessOutcome.Interrupted) {
    throw new CallInterruptedError({
      message: 'the command was interrupted before it finished',
      ...(outcome.message === undefined ? {} : { modelMessage: outcome.message }),
    })
  }
  if (outcome.kind === EProcessOutcome.Unreachable) {
    throw new DaemonUnreachableError({ mayHaveStarted: outcome.mayHaveStarted })
  }
  throw new Error(outcome.message)
}

const definedEnv = (env: Record<string, string | undefined>): Record<string, string> => {
  const defined: Record<string, string> = {}
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) defined[key] = value
  }
  return defined
}

export class DaemonProcessPort extends ProcessPort {
  constructor(
    private readonly args: {
      calls: Pick<RemoteCalls, 'invoke'>
      known?: Readonly<Record<string, string>> | undefined
      capabilities?: (() => readonly string[]) | undefined
    },
  ) {
    super()
  }

  spawn(args: SpawnCommand): ProcessHandle {
    const controller = new AbortController()
    const key = nextKey()
    const foreground = args.foreground
    const ownsForegroundDeadline =
      foreground !== undefined &&
      (this.args.capabilities?.() ?? []).includes(EDaemonCapability.ExecDeadline)
    const outputLimit = args.outputLimitBytes
    const daemonLimitsOutput =
      outputLimit !== undefined &&
      (this.args.capabilities?.() ?? []).includes(EDaemonCapability.ExecOutputLimit)
    let delivered = 0
    const clip = (bytes: Uint8Array): Uint8Array | null => {
      if (outputLimit === undefined) return bytes
      const room = Math.max(0, outputLimit - delivered)
      const kept = bytes.length <= room ? bytes : bytes.subarray(0, room)
      delivered += kept.length
      if (!daemonLimitsOutput && delivered >= outputLimit) controller.abort()
      return kept.length === 0 ? null : kept
    }
    let output: TransformStream<Uint8Array, Uint8Array> | null = new TransformStream<
      Uint8Array,
      Uint8Array
    >()
    const writer = output.writable.getWriter()
    const outcome = this.args.calls
      .invoke({
        key,
        op: {
          op: 'exec',
          argv: [...args.cmd],
          cwd: args.cwd,
          ...(args.env === undefined ? {} : { env: definedEnv(args.env) }),
          ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
          ...(daemonLimitsOutput && outputLimit !== undefined
            ? { outputLimitBytes: outputLimit }
            : {}),
          ...(ownsForegroundDeadline && foreground !== undefined
            ? { deadlineMs: foreground.timeoutMs, shellId: foreground.shellId }
            : {}),
        },
        signal: controller.signal,
        ...(scopeAttachOnly() ? { attachOnly: true } : {}),
        onOutput: (bytes) => {
          const kept = clip(bytes)
          if (kept !== null) void writer.write(kept)
        },
      })
      .then((result) =>
        result.status === ECallStatus.Failed
          ? failedOutcomeOf(result.error)
          : exitedOutcomeOf(result.value as ExecResult),
      )
      .catch(
        (error: unknown): ProcessOutcome =>
          error instanceof DaemonUnreachableError && foreground !== undefined
            ? {
                kind: EProcessOutcome.Unreachable,
                shellId: foreground.shellId,
                execKey: key,
                mayHaveStarted: error.mayHaveStarted,
              }
            : failedOutcomeOf(callFailureOf(error)),
      )
      .finally(() => {
        void writer.close().catch(() => undefined)
        output = null
      })
    const exited = outcome.then(exitCodeOf)
    exited.catch(() => undefined)
    return {
      get stdout() {
        return output === null ? new ReadableStream<Uint8Array>() : output.readable
      },
      stderr: new ReadableStream<Uint8Array>({ start: (sink) => sink.close() }),
      exited,
      outcome,
      terminate: () => controller.abort(),
      foregroundDeadlineOwned: ownsForegroundDeadline,
      moveToBackground: ({ shellId }) => this.adopt({ key, shellId }),
    }
  }

  private async adopt(args: { key: string; shellId: string }): Promise<boolean> {
    const result = await this.args.calls
      .invoke({
        key: nextKey(),
        op: { op: 'exec.background', execKey: args.key, shellId: args.shellId },
      })
      .catch(() => undefined)
    if (result === undefined || result.status !== ECallStatus.Ok) return false
    if (result.op !== 'exec.background') return false
    return result.value.adopted
  }

  override which(_args: { command: string; threadId?: ThreadId | undefined }): string | null {
    const known = this.args.known ?? DEFAULT_SANDBOX_COMMANDS
    return known[_args.command] ?? null
  }

  override async vendored(_args: {
    command: string
    threadId?: ThreadId | undefined
  }): Promise<null> {
    return null
  }
}
