import { ECallState, type ToolCallInput } from '../tool-runs'
import { workCallOf } from '../work-call'
import type { ToolActionCount, ToolSummary } from './types'

type Tally = { action: string; calls: number; files: Set<string> }

const COUNTS_FILES = new Set(['edit', 'read'])

const EXECUTED: ReadonlySet<ECallState> = new Set([ECallState.Ok, ECallState.Failed])

export function toolSummaryOf(calls: readonly ToolCallInput[]): ToolSummary {
  const work = calls.map((call) => workCallOf({ call, cwd: call.cwd ?? '' }))
  const tallies = new Map<string, Tally>()
  const files = new Set<string>()

  for (const call of work) {
    const held = tallies.get(call.action) ?? { action: call.action, calls: 0, files: new Set() }
    held.calls += 1
    if (call.path !== null) held.files.add(call.path)
    tallies.set(call.action, held)
    if (call.path !== null) files.add(call.path)
  }

  const actions: ToolActionCount[] = [...tallies.values()].map((tally) => ({
    action: tally.action,
    calls: tally.calls,
    files: COUNTS_FILES.has(tally.action) ? [...tally.files] : [],
  }))

  return {
    actions,
    calls: work.length,
    executed: calls.filter((call) => EXECUTED.has(call.state)).length,
    distinctFiles: files.size,
    failures: work.filter((call) => call.failed).length,
    live: work.some((call) => call.running),
  }
}
