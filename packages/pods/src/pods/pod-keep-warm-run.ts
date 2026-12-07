import { Sema } from 'async-sema'
import {
  KEEP_WARM_HOLD_MS,
  planKeepWarm,
  type KeepWarmInstance,
  type KeepWarmSession,
  type KeepWarmTarget,
} from './pod-keep-warm'

const KEEP_WARM_CONCURRENCY = 3
export const KEEP_WARM_RUN_BUDGET_MS = 20 * 60_000
const HOUR_MS = 60 * 60_000

export enum EKeepWarmOutcome {
  Warmed = 'warmed',
  Kept = 'kept',
  Failed = 'failed',
  Deferred = 'deferred',
}

export type KeepWarmDeps = {
  instances(): Promise<KeepWarmInstance[]>
  sessions(args: { podSessionIds: readonly string[] }): Promise<KeepWarmSession[]>
  /** Starts the instance and resolves once its daemon answers; throws past its budget. */
  wake(args: { instanceId: string }): Promise<void>
  pause(args: { ms: number }): Promise<void>
  /** Sleeps the instance under the session and lease fence; false leaves it awake. */
  sleepIfIdle(args: { target: KeepWarmTarget }): Promise<boolean>
  /** Mirrors a settled sleep into the session, in case the provider's webhook never lands. */
  settled(args: { target: KeepWarmTarget }): Promise<void>
  nowMs(): number
  log(line: string): void
}

export type KeepWarmSummary = {
  candidates: number
  warmed: number
  kept: number
  deferred: number
  failed: string[]
}

const warmOne = async (args: {
  deps: KeepWarmDeps
  target: KeepWarmTarget
}): Promise<EKeepWarmOutcome> => {
  const { deps, target } = args
  const startedAt = deps.nowMs()
  const describe = (outcome: string) =>
    `keep-warm ${target.instanceId} (pod ${target.podSessionId}, asleep ${(
      target.sleptForMs / HOUR_MS
    ).toFixed(1)} h): ${outcome} after ${deps.nowMs() - startedAt} ms awake`
  try {
    await deps.wake({ instanceId: target.instanceId })
    await deps.pause({ ms: KEEP_WARM_HOLD_MS })
    if (!(await deps.sleepIfIdle({ target }))) {
      deps.log(describe(`${EKeepWarmOutcome.Kept}, a host took ${target.podSessionId}, left awake`))
      return EKeepWarmOutcome.Kept
    }
  } catch (failure) {
    deps.log(describe(`${EKeepWarmOutcome.Failed}: ${String(failure)}`))
    return EKeepWarmOutcome.Failed
  }
  deps.log(describe(EKeepWarmOutcome.Warmed))
  try {
    await deps.settled({ target })
  } catch (failure) {
    deps.log(`keep-warm ${target.instanceId}: could not mirror the sleep: ${String(failure)}`)
  }
  return EKeepWarmOutcome.Warmed
}

const sleepingPodSessionIdsOf = (instances: readonly KeepWarmInstance[]): string[] => [
  ...new Set(
    instances.flatMap((instance) =>
      instance.status === 'sleeping' && instance.podSessionId !== undefined
        ? [instance.podSessionId]
        : [],
    ),
  ),
]

export const runPodKeepWarm = async (args: {
  deps: KeepWarmDeps
  now: Date
  concurrency?: number | undefined
  budgetMs?: number | undefined
}): Promise<KeepWarmSummary> => {
  const { deps } = args
  const runStartedAt = deps.nowMs()
  const budgetMs = args.budgetMs ?? KEEP_WARM_RUN_BUDGET_MS
  const instances = await deps.instances()
  const podSessionIds = sleepingPodSessionIdsOf(instances)
  const sessions = podSessionIds.length === 0 ? [] : await deps.sessions({ podSessionIds })
  const targets = planKeepWarm({ instances, sessions, nowMs: args.now.getTime() })
  const summary: KeepWarmSummary = {
    candidates: targets.length,
    warmed: 0,
    kept: 0,
    deferred: 0,
    failed: [],
  }
  const sema = new Sema(args.concurrency ?? KEEP_WARM_CONCURRENCY)
  const work = async (target: KeepWarmTarget): Promise<EKeepWarmOutcome> => {
    if (deps.nowMs() - runStartedAt >= budgetMs) return EKeepWarmOutcome.Deferred
    return warmOne({ deps, target })
  }
  await Promise.all(
    targets.map(async (target) => {
      await sema.acquire()
      try {
        const outcome = await work(target)
        if (outcome === EKeepWarmOutcome.Warmed) summary.warmed += 1
        else if (outcome === EKeepWarmOutcome.Kept) summary.kept += 1
        else if (outcome === EKeepWarmOutcome.Deferred) summary.deferred += 1
        else summary.failed.push(target.instanceId)
      } finally {
        sema.release()
      }
    }),
  )
  if (summary.deferred > 0) {
    deps.log(`keep-warm: run budget spent, ${summary.deferred} pods left for the next run`)
  }
  deps.log(
    `keep-warm: ${instances.length} instances, ${targets.length} candidates, ${summary.warmed} warmed, ${summary.kept} kept, ${summary.failed.length} failed`,
  )
  return summary
}
