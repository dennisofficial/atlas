import type { JsonValue, PluginViewFold, RecordEvent } from '@dltech/atlas-core'
import {
  type FactoryJob,
  type FactoryListOutput,
  type FactoryView,
  type Routine,
  type RoutinePromptOutput,
} from '@dltech/atlas-protocol'
import type { z } from 'zod'

import { onceInReceipt } from './effect-receipts'
import {
  addFactoryJobIn,
  changeFactoryIn,
  type FactoryAddJobRequest,
  type FactoryChangeRequest,
  type FactoryTurnOnRequest,
  turnFactoryOffIn,
  turnFactoryOnIn,
} from './factory-ops'
import { factoryOverviewIn, factorySummaryOf } from './factory-overview'
import { type FactoryScope, readOwnedFactoryProjectIn } from './factory-project'
import { runPromptIn } from './factory-run'
import { factoryViewIn, SHIPPED_WINDOW_MS } from './factory-views'
import type { LeaseOps } from './lease-ops'
import type { ControlStorePort, ControlTx, EffectReceiptKey } from './port'
import { replayedRoutineOf, storedRoutineOf } from './routine-receipts'
import { RoutineNotFoundError, routineOf } from './routine-service'
import { mainThreadLiveViewIn } from './session-liveness'

type Receipted = { receipt?: EffectReceiptKey | undefined }

export class Factory {
  constructor(
    private readonly deps: {
      store: ControlStorePort
      leases: LeaseOps
      nowIn: (tx: ControlTx) => Promise<string>
      eventSchema?: z.ZodType<RecordEvent> | undefined
      pluginViews?: readonly PluginViewFold[] | undefined
    },
  ) {}

  async read(request: FactoryScope & { since?: string | undefined }): Promise<FactoryView> {
    const view = await this.deps.store.transact(async (tx) => {
      const project = await readOwnedFactoryProjectIn({ tx, scope: request })
      const since = await this.sinceIn(tx, request.since)
      return factoryViewIn({ tx, userId: request.userId, project, since })
    })
    return { ...view, jobs: await this.withStates(view.jobs) }
  }

  async overview(request: {
    userId: string
    since?: string | undefined
  }): Promise<FactoryListOutput> {
    const draft = await this.deps.store.transact(async (tx) => {
      const since = await this.sinceIn(tx, request.since)
      return factoryOverviewIn({ tx, userId: request.userId, since })
    })
    const projects = []
    for (const { summary, jobs } of draft.projects) {
      projects.push(factorySummaryOf({ summary, jobs: await this.withStates(jobs) }))
    }
    return { projects, decisions: draft.decisions }
  }

  async turnOn(request: FactoryTurnOnRequest & Receipted): Promise<FactoryView> {
    const { receipt, ...turn } = request
    await this.writeOnce(receipt, async (tx) =>
      turnFactoryOnIn({ tx, request: turn, at: await this.deps.nowIn(tx) }),
    )
    return this.read(turn)
  }

  async turnOff(request: FactoryScope & Receipted): Promise<FactoryView> {
    const { receipt, ...scope } = request
    await this.writeOnce(receipt, (tx) => turnFactoryOffIn({ tx, ...scope }))
    return this.read(scope)
  }

  async change(request: FactoryChangeRequest & Receipted): Promise<FactoryView> {
    const { receipt, ...change } = request
    await this.writeOnce(receipt, (tx) => changeFactoryIn({ tx, request: change }))
    return this.read(change)
  }

  async addJob(request: FactoryAddJobRequest & Receipted): Promise<Routine> {
    const { receipt, ...add } = request
    const row = await this.deps.store.transact(async (tx) =>
      onceInReceipt({
        tx,
        receipt,
        decode: replayedRoutineOf,
        encode: (value): JsonValue => storedRoutineOf(value),
        run: async () => addFactoryJobIn({ tx, request: add, at: await this.deps.nowIn(tx) }),
      }),
    )
    return routineOf(row)
  }

  async runPrompt(request: { userId: string; routineId: string }): Promise<RoutinePromptOutput> {
    return this.deps.store.transact(async (tx) => {
      const routine = await tx.readRoutine(request.routineId)
      if (routine === undefined || routine.userId !== request.userId) {
        throw new RoutineNotFoundError(request.routineId)
      }
      return { prompt: await runPromptIn({ tx, routine }) }
    })
  }

  private async writeOnce(
    receipt: EffectReceiptKey | undefined,
    write: (tx: ControlTx) => Promise<void>,
  ): Promise<void> {
    await this.deps.store.transact((tx) =>
      onceInReceipt({
        tx,
        receipt,
        decode: () => undefined,
        encode: () => true,
        run: () => write(tx),
      }),
    )
  }

  private async sinceIn(tx: ControlTx, since: string | undefined): Promise<string> {
    if (since !== undefined) return since
    return new Date(Date.parse(await this.deps.nowIn(tx)) - SHIPPED_WINDOW_MS).toISOString()
  }

  private async withStates(jobs: readonly FactoryJob[]): Promise<FactoryJob[]> {
    const read: FactoryJob[] = []
    for (const job of jobs) read.push(await this.withState(job))
    return read
  }

  private async withState(job: FactoryJob): Promise<FactoryJob> {
    const { lastRun } = job
    const sessionId = lastRun?.sessionId ?? null
    if (lastRun === null || sessionId === null) return job
    const live = await this.deps.store.transact(async (tx) =>
      mainThreadLiveViewIn({
        tx,
        leases: this.deps.leases,
        sessionId,
        now: await this.deps.nowIn(tx),
        eventSchema: this.deps.eventSchema,
        pluginViews: this.deps.pluginViews,
      }),
    )
    return { ...job, lastRun: { ...lastRun, state: live?.value.status.state ?? null } }
  }
}
