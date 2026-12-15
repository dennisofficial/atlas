import {
  CallInterruptedError,
  EProcessOutcome,
  outcomeOf,
  type ProcessPort,
  type ThreadId,
} from '@dltech/atlas-core'
import { ECallFailure } from '@dltech/atlas-protocol'

import {
  GREP_OUTPUT_LIMIT_BYTES,
  GREP_TIMEOUT_MS,
  readBounded,
  type GrepBudget,
} from './grep-budget'

const TIMEOUT_EXIT_CODE = 124
const TIMEOUT_REASON = `the search reached its ${GREP_TIMEOUT_MS / 1000}-second time limit`
const OUTPUT_REASON = `the search exceeded ${GREP_OUTPUT_LIMIT_BYTES / (1024 * 1024)} MiB of output`

export type SearchRun = {
  stdout: string
  stderr: string
  exitCode: number
  partial?: string | undefined
}

export const interruptedGrep = (): CallInterruptedError =>
  new CallInterruptedError({ message: 'the grep search was interrupted before it finished' })

export const timedOutSearch = (): SearchRun => ({
  stdout: '',
  stderr: '',
  exitCode: TIMEOUT_EXIT_CODE,
  partial: TIMEOUT_REASON,
})

export async function runSearcher(args: {
  cmd: readonly string[]
  processes: ProcessPort
  cwd: string
  signal: AbortSignal
  threadId: ThreadId
  budget: GrepBudget
}): Promise<SearchRun | undefined> {
  const { signal, budget } = args
  if (signal.aborted) throw interruptedGrep()
  const timeoutMs = budget.deadlineAt - Date.now()
  if (timeoutMs <= 0) return timedOutSearch()
  const handle = args.processes.spawn({
    cmd: args.cmd,
    cwd: args.cwd,
    threadId: args.threadId,
    timeoutMs,
    outputLimitBytes: budget.remainingBytes + 1,
  })
  let stopped = false
  const handleAbort = (): void => {
    if (stopped) return
    stopped = true
    handle.terminate()
  }
  let timedOut = false
  const watchdog = setTimeout(() => {
    timedOut = true
    handleAbort()
  }, timeoutMs)
  signal.addEventListener('abort', handleAbort, { once: true })
  if (signal.aborted) handleAbort()
  try {
    const [stdout, stderr, outcome] = await Promise.all([
      readBounded({ stream: handle.stdout, budget, stop: handleAbort }),
      readBounded({ stream: handle.stderr, budget, stop: handleAbort }),
      outcomeOf(handle),
    ])
    if (signal.aborted) throw interruptedGrep()
    if (outcome.kind === EProcessOutcome.Failed && outcome.code === ECallFailure.SpawnFailed) {
      await handle.exited.catch(() => undefined)
      return undefined
    }
    const exitCode = await handle.exited
    if (budget.remainingBytes < 0) return { stdout, stderr, exitCode, partial: OUTPUT_REASON }
    if (timedOut || exitCode === TIMEOUT_EXIT_CODE) return { ...timedOutSearch(), stdout, stderr }
    return { stdout, stderr, exitCode }
  } catch (error) {
    handleAbort()
    throw error
  } finally {
    clearTimeout(watchdog)
    signal.removeEventListener('abort', handleAbort)
  }
}
