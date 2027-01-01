import type { JsonValue, PluginViewFold } from '@dltech/atlas-core'
import {
  type FactoryListOutput,
  type FactoryView,
  type Routine,
  type RoutinePromptOutput,
} from '@dltech/atlas-protocol'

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
import { factoryOverviewIn } from './factory-overview'
import { type FactoryScope, readOwnedFactoryProjectIn } from './factory-project'
import { runPromptIn } from './factory-run'
import { factoryViewIn, SHIPPED_WINDOW_MS } from './factory-views'
import type { ControlStorePort, ControlTx, EffectReceiptKey } from './port'
import { replayedRoutineOf, storedRoutineOf } from './routine-receipts'
import { RoutineNotFoundError, routineOf } from './routine-service'
import type { StaleDigestView } from './session-digest-view'

type Receipted = { receipt?: EffectReceiptKey | undefined }

export class Factory {
  constructor(
    private readonly deps: {
      store: ControlStorePort
      nowIn: (tx: ControlTx) => Promise<string>
      catchUp: (stale: readonly StaleDigestView[]) => void
      pluginViews?: readonly PluginViewFold[] | undefined
    },
  ) {}

  async read(request: FactoryScope & { since?: string | undefined }): Promise<FactoryView> {
    const { view, stale } = await this.deps.store.transact(async (tx) => {
      const project = await readOwnedFactoryProjectIn({ tx, scope: request })
      const now = await this.deps.nowIn(tx)
      const since = sinceOf({ now, since: request.since })
      const { pluginViews } = this.deps
      return factoryViewIn({ tx, userId: request.userId, project, since, now, pluginViews })
    })
    this.deps.catchUp(stale)
    return view
  }

  async overview(request: {
    userId: string
    since?: string | undefined
  }): Promise<FactoryListOutput> {
    const { output, stale } = await this.deps.store.transact(async (tx) => {
      const now = await this.deps.nowIn(tx)
      const since = sinceOf({ now, since: request.since })
      const { pluginViews } = this.deps
      return factoryOverviewIn({ tx, userId: request.userId, since, now, pluginViews })
    })
    this.deps.catchUp(stale)
    return output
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
}

const sinceOf = (args: { now: string; since: string | undefined }): string =>
  args.since ?? new Date(Date.parse(args.now) - SHIPPED_WINDOW_MS).toISOString()
