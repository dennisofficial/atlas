import type { OomMemory } from '@dltech/atlas-core'
import {
  CallFailureError,
  ECallFailure,
  EExecOutcome,
  type ExecOp,
  type ExecResult,
  type ShellInfo,
} from '@dltech/atlas-protocol'
import type { CallContext, DurableCall } from '@dltech/atlas-protocol/engine'

import type { KeptProcess } from '../../keeper/kept-process'
import type { ManagedExit } from '../../process/managed'
import { keeperOf, type DaemonOpsDeps } from '../deps'
import type { ExecMeta } from '../kept-meta'
import { oomRecorderOf } from '../oom/recorder'
import type { AdoptRequest, ExecHold, ShellsRegistry } from '../shells/registry'

type FollowArgs = {
  deps: DaemonOpsDeps
  registry: ShellsRegistry
  op: ExecOp
  ctx: CallContext
  process: KeptProcess
  meta: ExecMeta
}

const outcomeOf = (args: { oom: boolean; cancelled: boolean; timedOut: boolean }): EExecOutcome => {
  if (args.oom) return EExecOutcome.OomKilled
  if (args.cancelled) return EExecOutcome.Cancelled
  if (args.timedOut) return EExecOutcome.TimedOut
  return EExecOutcome.Exited
}

const until = (at: number): number => Math.max(0, at - Date.now())

export const noOutputStore = (): CallFailureError =>
  new CallFailureError({
    code: ECallFailure.Internal,
    message: 'this daemon has nowhere to store the output of a command',
  })

const durableOf = (ctx: CallContext): DurableCall => {
  if (ctx.durable === undefined) throw noOutputStore()
  return ctx.durable
}

const exitedResult = async (
  args: FollowArgs & { meta: ExecMeta; exit: ManagedExit },
): Promise<ExecResult> => {
  const { deps, ctx, op, process, meta, exit } = args
  const durable = durableOf(ctx)
  durable.afterPersist(() => keeperOf(deps).release(process.id))
  const outputBytes = await durable.outputGrew({ lost: process.lost })
  let memory: OomMemory | null = null
  if (exit.oom) {
    ctx.publish({ type: 'exec.oom-kill', key: ctx.key })
    memory = oomRecorderOf(deps).command({
      processes: exit.oomKills,
      command: meta.command,
      publish: ctx.publish,
    })
  }
  return {
    exitCode: exit.exitCode,
    signal: exit.signal,
    outcome: outcomeOf({
      oom: exit.oom,
      cancelled:
        ctx.signal.aborted || meta.cancelled === true || outputBytes === op.outputLimitBytes,
      timedOut: meta.timedOut === true,
    }),
    outputBytes,
    ...(memory === null ? {} : { memory }),
  }
}

export const backgroundedResult = async (args: {
  ctx: CallContext
  shellId: string
  lost?: boolean | undefined
}): Promise<ExecResult> => ({
  exitCode: null,
  signal: null,
  outcome: EExecOutcome.Backgrounded,
  outputBytes: await durableOf(args.ctx).outputGrew({ lost: args.lost }),
  shellId: args.shellId,
})

export const followExec = async (args: FollowArgs): Promise<ExecResult> => {
  const { registry, op, ctx, process } = args
  let meta = args.meta
  const note = (change: Partial<ExecMeta>): void => {
    meta = { ...meta, ...change }
    process.setMeta(meta)
  }
  const durable = durableOf(ctx)
  process.onGrowth(() => void durable.outputGrew({ lost: process.lost }))
  const timer =
    meta.timeoutAt === undefined
      ? undefined
      : setTimeout(() => {
          note({ timedOut: true })
          process.kill()
        }, until(meta.timeoutAt))
  const handleAbort = (): void => {
    note({ cancelled: true })
    process.kill()
  }
  ctx.signal.addEventListener('abort', handleAbort, { once: true })
  if (ctx.signal.aborted) handleAbort()

  const hold: ExecHold = {
    key: ctx.key,
    command: meta.command,
    process,
    detach: () => {
      if (timer !== undefined) clearTimeout(timer)
      ctx.signal.removeEventListener('abort', handleAbort)
    },
  }
  let decided = false
  let settled = false
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined
  let announce: ((request: AdoptRequest) => void) | null = null
  const adoption = new Promise<AdoptRequest>((resolve) => {
    announce = resolve
  })
  const deadline = new Promise<{ info: ShellInfo; lost: boolean } | null>((resolve, reject) => {
    const { deadlineAt } = meta
    const shellId = op.shellId
    if (deadlineAt === undefined || shellId === undefined) return
    deadlineTimer = setTimeout(() => {
      if (settled) return
      void registry.handOver({ shellId, hold }).then((handed) => {
        if (handed === null) {
          note({ timedOut: true })
          process.kill()
        }
        resolve(handed)
      }, reject)
    }, until(deadlineAt))
  })
  registry.offers.set(ctx.key, (request) => {
    if (decided) {
      request.answer({ adopted: false })
      return
    }
    decided = true
    announce?.(request)
  })

  try {
    const exit = process.exit()
    const first = await Promise.race([
      exit.then((value) => ({ kind: 'exit' as const, value })),
      adoption.then((request) => ({ kind: 'claim' as const, request })),
      deadline.then((handed) => ({ kind: 'deadline' as const, handed })),
    ])
    if (first.kind === 'deadline' && first.handed !== null) {
      settled = true
      decided = true
      const { info, lost } = first.handed
      return await backgroundedResult({ ctx, shellId: info.shellId, lost })
    }
    if (first.kind === 'claim') {
      settled = true
      const handed = await registry
        .handOver({ shellId: first.request.shellId, hold })
        .catch((error: unknown) => {
          first.request.answer({ adopted: false })
          throw error
        })
      if (handed === null) {
        first.request.answer({ adopted: false })
      } else {
        first.request.answer({ adopted: true, info: handed.info })
        const { info, lost } = handed
        return await backgroundedResult({ ctx, shellId: info.shellId, lost })
      }
    }
    settled = true
    decided = true
    const ended = first.kind === 'exit' ? first.value : await exit
    return await exitedResult({ ...args, meta, exit: ended })
  } finally {
    registry.offers.delete(ctx.key)
    if (timer !== undefined) clearTimeout(timer)
    if (deadlineTimer !== undefined) clearTimeout(deadlineTimer)
    ctx.signal.removeEventListener('abort', handleAbort)
  }
}
