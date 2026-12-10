import { db } from '@dltech/atlas-db'
import { lockPodRetireIn } from '@dltech/atlas-control/postgres'
import {
  ARCHIVED_SANDBOX_GRACE_MS,
  endPodTerminals,
  linkedSandboxInstanceIds,
  podStillRetirableIn,
  recordSandboxRunClose,
  sweepPods,
  type LinkedInstanceIds,
  type PodFence,
  type PodSweepScope,
  type PodSweepSummary,
  type Pods,
} from '@dltech/atlas-pods'
import { triggerLog } from '../trigger-logger'

const retirementFenceOf =
  (now: Date): PodFence =>
  async ({ podSessionId, act }) =>
    db.transaction(async (tx) => {
      await lockPodRetireIn({ tx, podSessionId })
      if (!(await podStillRetirableIn({ tx, podSessionId, now }))) return 'kept'
      await act()
      return 'acted'
    })

export type OrphanPodSweepDeps = {
  pods: () => Promise<Pods>
  podScopes: () => Promise<readonly PodSweepScope[]>
  softDeleteArchived: (args: { cutoff: Date; at: Date }) => Promise<number>
  markPreviewDeleting: (args: { podSessionId: string }) => Promise<void>
  linkedInstanceIds?: LinkedInstanceIds | undefined
}

export type OrphanPodSweepRun = {
  sweep: PodSweepSummary | null
  softDeleted: number | null
  failedScopes: string[]
}

export async function runOrphanPodSweep(args: {
  now: Date
  deps: OrphanPodSweepDeps
  log?: (line: string) => void
  fail?: (line: string) => void
}): Promise<OrphanPodSweepRun> {
  const log = args.log ?? ((line: string) => triggerLog.log(line))
  const fail = args.fail ?? ((line: string) => triggerLog.error(line))
  const failedScopes: string[] = []
  let succeeded = 0
  const inScope = async <T>(scope: {
    label: string
    run: () => Promise<T>
  }): Promise<T | undefined> => {
    try {
      return await scope.run()
    } catch (failure) {
      failedScopes.push(scope.label)
      fail(`${scope.label}: could not run: ${String(failure)}`)
      return undefined
    }
  }
  const sweep = await inScope({
    label: 'pods',
    run: async () => {
      const pods = await args.deps.pods()
      return sweepPods({
        scopes: await args.deps.podScopes(),
        pods,
        fence: retirementFenceOf(args.now),
        linkedInstanceIds: args.deps.linkedInstanceIds ?? linkedSandboxInstanceIds,
        onRetired: async ({ podSessionId }) => {
          await args.deps
            .markPreviewDeleting({ podSessionId })
            .catch((failure: unknown) =>
              fail(`preview tunnel of ${podSessionId}: ${String(failure)}`),
            )
          const sessionIds = pods.sessionIdsByPod.get(podSessionId) ?? []
          if (sessionIds.length === 0) return
          await db.orm.public.Session.where((session) => session.id.in(sessionIds))
            .where((session) => session.archivedAt.isNotNull())
            .updateAndCount({ podRetiredAt: new Date() })
        },
        onStopped: async ({ podSessionId }) => {
          await recordSandboxRunClose({ sessionId: podSessionId })
        },
        endTerminals: (terminals) => endPodTerminals(terminals),
        now: args.now,
        dryRun: false,
        log,
      })
    },
  })
  if (sweep !== undefined) {
    failedScopes.push(...sweep.failedScopes)
    succeeded += sweep.scopes - sweep.failedScopes.length
  }
  const softDeleted = await inScope({
    label: 'archive retention',
    run: () =>
      args.deps.softDeleteArchived({
        cutoff: new Date(args.now.getTime() - ARCHIVED_SANDBOX_GRACE_MS),
        at: args.now,
      }),
  })
  if (softDeleted !== undefined) {
    succeeded += 1
    log(`soft-deleted ${softDeleted} sessions archived past the grace`)
  }
  if (succeeded === 0) {
    throw new Error(`orphan-pod-sweep could not run any scope: ${failedScopes.join(', ')}`)
  }
  return {
    sweep: sweep ?? null,
    softDeleted: softDeleted ?? null,
    failedScopes,
  }
}
