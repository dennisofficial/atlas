import { createHash } from 'node:crypto'

import {
  CallInterruptedError,
  EProcessOutcome,
  type ProcessPort,
  type ThreadId,
  type ToolOutcome,
  type ToolOutputChunk,
  type ToolSpanDetail,
} from '@dltech/atlas-core'

import {
  MAXIMUM_OUTPUT_CHARACTERS,
  mergeStreams,
  NEVER_SENT_REASON,
  renderBackgroundedText,
  renderLostContactText,
  renderModelText,
} from './bash-output'
import type { BashForegroundOutput, BashStillRunningOutput } from './bash-tool-output'
import { bashExecOutcomeOf, bashSpanDetailOf, EBashExecOutcome } from './bash-span-detail'
import {
  messageOf,
  readShell,
  render,
  startShell,
  terminatorFor,
  type Shell,
  type ShellOutput,
} from './shell-process'

export const newShellId = (): string => `shell-${crypto.randomUUID().slice(0, 8)}`

const replayedShellIdOf = (idempotencyKey: string): string =>
  `shell-${createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 8)}`

const OOM_KILLED_EXIT_CODE = 137

const adoptShell = async (args: {
  move: NonNullable<Shell['moveToBackground']>
  shellId: string
}): Promise<boolean> => {
  try {
    return await args.move({ shellId: args.shellId })
  } catch {
    return false
  }
}

const readWithinWindow = async (args: {
  shell: Shell
  timeoutMs: number
  shellId: string
  signal: AbortSignal
  onOutput?: ((chunk: ToolOutputChunk) => void) | undefined
}): Promise<{ read: ShellOutput; deadlineFired: boolean }> => {
  const terminate = terminatorFor(args.shell)
  const daemonOwnsDeadline = args.shell.foregroundDeadlineOwned === true
  let deadlineFired = false

  const handOver = async (): Promise<void> => {
    const move = args.shell.moveToBackground
    if (move === undefined) {
      terminate()
      return
    }
    const adopted = await adoptShell({ move, shellId: args.shellId })
    if (!adopted) terminate()
  }

  const deadline = daemonOwnsDeadline
    ? undefined
    : setTimeout(() => {
        deadlineFired = true
        void handOver()
      }, args.timeoutMs)
  args.signal.addEventListener('abort', terminate, { once: true })
  try {
    const read = await readShell({
      shell: args.shell,
      limit: MAXIMUM_OUTPUT_CHARACTERS,
      ...(args.onOutput === undefined ? {} : { onOutput: args.onOutput }),
    })
    return { read, deadlineFired }
  } finally {
    if (deadline !== undefined) clearTimeout(deadline)
    args.signal.removeEventListener('abort', terminate)
  }
}

export async function runForeground(args: {
  command: string
  description: string
  cwd: string
  timeoutMs: number
  maximumTimeoutMs: number
  processes: ProcessPort
  env: Record<string, string>
  threadId: ThreadId
  idempotencyKey: string
  signal: AbortSignal
  onOutput?: ((chunk: ToolOutputChunk) => void) | undefined
  foregroundOnly?: boolean | undefined
}): Promise<ToolOutcome> {
  const startedAt = performance.now()
  if (args.signal.aborted) {
    return {
      ok: false,
      reason: 'the operator interrupted the turn before the command started',
    }
  }
  const detailOf = (exec: {
    outcome: EBashExecOutcome
    exitCode?: number | undefined
  }): ToolSpanDetail =>
    bashSpanDetailOf({
      command: args.command,
      outcome: exec.outcome,
      exitCode: exec.exitCode,
      durationMs: performance.now() - startedAt,
    })

  const shellId = replayedShellIdOf(args.idempotencyKey)
  const started = startShell({
    command: args.command,
    cwd: args.cwd,
    processes: args.processes,
    env: () => args.env,
    threadId: args.threadId,
    foreground: { timeoutMs: args.timeoutMs, shellId },
  })
  if (!started.ok) return { ...started, spanDetail: detailOf({ outcome: EBashExecOutcome.Exit }) }

  let waited: { read: ShellOutput; deadlineFired: boolean }
  try {
    waited = await readWithinWindow({
      shell: started.shell,
      timeoutMs: args.timeoutMs,
      shellId,
      signal: args.signal,
      onOutput: args.onOutput,
    })
  } catch (error) {
    if (error instanceof CallInterruptedError) throw error
    return {
      ok: false,
      reason: `the command could not be read back: ${messageOf(error)}`,
      spanDetail: detailOf({ outcome: EBashExecOutcome.Exit }),
    }
  }

  const { read, deadlineFired } = waited
  const merged = mergeStreams({ stdout: read.stdout, stderr: read.stderr })

  if (read.outcome.kind === EProcessOutcome.Unreachable && !read.outcome.mayHaveStarted) {
    return {
      ok: false,
      reason: NEVER_SENT_REASON,
      spanDetail: detailOf({ outcome: EBashExecOutcome.Unreachable }),
    }
  }

  if (
    read.outcome.kind === EProcessOutcome.Backgrounded ||
    read.outcome.kind === EProcessOutcome.Unreachable
  ) {
    const lostContact = read.outcome.kind === EProcessOutcome.Unreachable
    const lost =
      read.outcome.kind === EProcessOutcome.Unreachable
        ? { lostContact: true as const, execKey: read.outcome.execKey }
        : {}
    const shell = { command: args.command, shellId: read.outcome.shellId, merged: merged.text }
    const rendered = lostContact
      ? renderLostContactText(shell)
      : renderBackgroundedText({ ...shell, timeoutMs: args.timeoutMs })
    return {
      ok: true,
      output: {
        command: args.command,
        description: args.description,
        shellId: read.outcome.shellId,
        backgrounded: true,
        ...lost,
        timedOut: false,
        stdout: render(read.stdout),
        stderr: render(read.stderr),
        truncated: merged.truncated,
      } satisfies BashStillRunningOutput,
      modelText: rendered.text,
      ...(rendered.envelope === undefined ? {} : { envelope: rendered.envelope }),
      spanDetail: detailOf({
        outcome: lostContact ? EBashExecOutcome.Unreachable : EBashExecOutcome.Timeout,
      }),
    }
  }

  const oomKilled = read.outcome.kind === EProcessOutcome.OomKilled
  const memory = read.outcome.kind === EProcessOutcome.OomKilled ? read.outcome.memory : undefined
  const timedOut = deadlineFired && !oomKilled

  if (args.signal.aborted && !timedOut && !oomKilled) {
    return {
      ok: false,
      reason: 'the operator interrupted the turn while the command was running',
      spanDetail: detailOf({ outcome: EBashExecOutcome.Cancelled }),
    }
  }

  if (read.outcome.kind === EProcessOutcome.Failed) {
    return {
      ok: false,
      reason: `the command could not be run to completion (${read.outcome.code}): ${read.outcome.message}`,
      spanDetail: detailOf({ outcome: EBashExecOutcome.Exit }),
    }
  }

  const exitCode =
    read.outcome.kind === EProcessOutcome.Exited ? read.outcome.code : OOM_KILLED_EXIT_CODE
  const exec = bashExecOutcomeOf({ oomKilled, timedOut, exitCode })
  const withExitCode =
    exec === EBashExecOutcome.Ok || exec === EBashExecOutcome.Exit || exec === EBashExecOutcome.Oom

  const rendered = renderModelText({
    command: args.command,
    merged: merged.text,
    exitCode,
    timedOut,
    oomKilled,
    memory,
    timeoutMs: args.timeoutMs,
    maximumTimeoutMs: args.maximumTimeoutMs,
    ...(args.foregroundOnly === true ? { foregroundOnly: true } : {}),
  })

  return {
    ok: true,
    output: {
      command: args.command,
      description: args.description,
      exitCode,
      stdout: render(read.stdout),
      stderr: render(read.stderr),
      truncated: merged.truncated,
      timedOut,
      ...(oomKilled ? { oomKilled: true } : {}),
    } satisfies BashForegroundOutput,
    modelText: rendered.text,
    ...(rendered.envelope === undefined ? {} : { envelope: rendered.envelope }),
    spanDetail: detailOf({
      outcome: exec,
      ...(withExitCode ? { exitCode } : {}),
    }),
  }
}
