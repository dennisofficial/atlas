import {
  type BacklogActor,
  type BacklogPlace,
  EBacklogState,
  isClosedBacklogState,
  type JsonValue,
  OPEN_BACKLOG_STATES,
} from '@dltech/atlas-core'
import {
  type BacklogDecisionsOutput,
  type BacklogItemView,
  type BacklogListOutput,
  type BacklogOutcome,
  type BacklogReadOutput,
  backlogItemViewSchema,
  backlogOutcomeSchema,
} from '@dltech/atlas-protocol'

import {
  answerBacklogItemIn,
  type BacklogAnswerDelivery,
  type BacklogAnswerRequest,
} from './backlog-answer-ops'
import { claimBacklogItemIn } from './backlog-claim-ops'
import {
  addBacklogItemIn,
  type BacklogDraft,
  type BacklogEditChange,
  changeBacklogItemIn,
} from './backlog-ops'
import { EBacklogOrder } from './backlog-port'
import {
  type BacklogStart,
  type BacklogStartRequest,
  type BacklogTalkRequest,
  startBacklogItemIn,
  talkAboutBacklogItemIn,
} from './backlog-start-ops'
import { type BacklogScope, type BacklogWrite, requireBacklogIn } from './backlog-tx-helpers'
import {
  backlogEntryViewOf,
  backlogItemViewOf,
  backlogNamesIn,
  backlogOutcomeIn,
  backlogSummaryOf,
} from './backlog-views'
import { onceInReceipt } from './effect-receipts'
import { BacklogAnswerOvertakenError } from './errors'
import type { ControlStorePort, ControlTx, EffectReceiptKey, PrRef } from './port'

export const BACKLOG_LIST_LIMIT = 200

const SEARCH_WORDS = 8

type Written = { by: BacklogActor; receipt?: EffectReceiptKey | undefined }
type Opened = { outcome: BacklogOutcome; modelRef: string | null }

export type BacklogListRequest = BacklogScope & {
  states?: readonly EBacklogState[] | undefined
  routineId?: string | null | undefined
  query?: string | undefined
  limit?: number | undefined
}

const wordsOf = (query: string | undefined): string[] =>
  (query ?? '')
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, SEARCH_WORDS)

export class Backlog {
  constructor(
    private readonly deps: {
      store: ControlStorePort
      nowIn: (tx: ControlTx) => Promise<string>
    },
  ) {}

  async list(request: BacklogListRequest): Promise<BacklogListOutput> {
    const states = request.states ?? OPEN_BACKLOG_STATES
    const filter = {
      projectId: request.projectId,
      states,
      routineId: request.routineId,
      words: wordsOf(request.query),
    }
    const order = states.every(isClosedBacklogState) ? EBacklogOrder.LastClosed : EBacklogOrder.Rank
    const limit = Math.max(1, Math.min(request.limit ?? BACKLOG_LIST_LIMIT, BACKLOG_LIST_LIMIT))
    return this.deps.store.transact(async (tx) => {
      await requireBacklogIn({ tx, scope: request })
      const items = await tx.listBacklogItems({ ...filter, order, limit })
      const total = items.length < limit ? items.length : await tx.countBacklogItems(filter)
      const names = await backlogNamesIn({ tx, items })
      return { items: items.map((item) => backlogSummaryOf({ names, item })), total }
    })
  }

  async decisions(request: { userId: string }): Promise<BacklogDecisionsOutput> {
    return this.deps.store.transact(async (tx) => {
      const projects = await tx.readOwnedProjects(request)
      const items = await tx.openBacklogDecisions([...projects.keys()])
      const names = await backlogNamesIn({ tx, items })
      const askedAt = (item: (typeof items)[number]) => item.decision?.askedAt ?? ''
      const oldestFirst = items.toSorted((left, right) =>
        askedAt(left).localeCompare(askedAt(right)),
      )
      return {
        items: oldestFirst.map((item) => ({
          ...backlogSummaryOf({ names, item }),
          projectName: projects.get(item.projectId) ?? '',
        })),
      }
    })
  }

  async read(request: BacklogScope & { number: number }): Promise<BacklogReadOutput | undefined> {
    const { projectId, number } = request
    return this.deps.store.transact(async (tx) => {
      await requireBacklogIn({ tx, scope: request })
      const item = await tx.readBacklogItem({ projectId, number })
      if (item === undefined) return undefined
      const entries = await tx.readBacklogEntries({ projectId, number })
      const names = await backlogNamesIn({ tx, items: [item], entries })
      return {
        item: backlogItemViewOf({ names, item }),
        entries: entries.map((entry) => backlogEntryViewOf({ names, entry })),
      }
    })
  }

  async add(
    request: BacklogScope & Written & { draft: BacklogDraft; place?: BacklogPlace | undefined },
  ): Promise<BacklogItemView> {
    const { receipt, draft, place, by, ...scope } = request
    return this.write({
      scope,
      receipt,
      decode: (result) => backlogItemViewSchema.parse(result),
      run: async ({ tx, at }) => {
        const item = await addBacklogItemIn({ tx, scope, draft, place, by, at })
        return backlogItemViewOf({ names: await backlogNamesIn({ tx, items: [item] }), item })
      },
    })
  }

  async change(
    request: BacklogScope &
      Written & {
        number: number
        changes: readonly BacklogEditChange[]
        place?: BacklogPlace | undefined
        pullRequest?: PrRef | undefined
      },
  ): Promise<BacklogOutcome> {
    const { receipt, number, changes, place, pullRequest, by, ...scope } = request
    return this.writeOutcome({
      scope,
      receipt,
      run: ({ tx, at }) =>
        changeBacklogItemIn({ tx, scope, number, changes, place, pullRequest, by, at }),
    })
  }

  async claim(
    request: BacklogScope &
      Written & { number: number; sessionId: string; area?: readonly string[] | undefined },
  ): Promise<BacklogOutcome> {
    const { receipt, number, sessionId, area, by, ...scope } = request
    return this.writeOutcome({
      scope,
      receipt,
      run: ({ tx, at }) => claimBacklogItemIn({ tx, scope, number, sessionId, area, by, at }),
    })
  }

  async answer(
    args: { scope: BacklogScope; by: BacklogActor } & { request: BacklogAnswerRequest },
  ): Promise<{ outcome: BacklogOutcome; delivery: BacklogAnswerDelivery | null }> {
    const attempt = () =>
      this.inBacklog(args.scope, async ({ tx, at }) => {
        const { write, delivery } = await answerBacklogItemIn({ tx, ...args, at })
        return { outcome: await backlogOutcomeIn({ tx, write }), delivery }
      })
    return attempt().catch((failure: unknown) => {
      if (failure instanceof BacklogAnswerOvertakenError) return attempt()
      throw failure
    })
  }

  async start(args: {
    scope: BacklogScope
    by: BacklogActor
    request: BacklogStartRequest
  }): Promise<Opened> {
    return this.opened(args.scope, ({ tx, at }) => startBacklogItemIn({ tx, ...args, at }))
  }

  async talk(args: {
    scope: BacklogScope
    by: BacklogActor
    request: BacklogTalkRequest
  }): Promise<Opened> {
    return this.opened(args.scope, ({ tx, at }) => talkAboutBacklogItemIn({ tx, ...args, at }))
  }

  private opened(
    scope: BacklogScope,
    open: (args: { tx: ControlTx; at: string }) => Promise<BacklogStart>,
  ): Promise<Opened> {
    return this.inBacklog(scope, async ({ tx, at }) => {
      const { write, modelRef } = await open({ tx, at })
      return { outcome: await backlogOutcomeIn({ tx, write }), modelRef }
    })
  }

  private inBacklog<T>(
    scope: BacklogScope,
    run: (args: { tx: ControlTx; at: string }) => Promise<T>,
  ): Promise<T> {
    return this.deps.store.transact(async (tx) => {
      await requireBacklogIn({ tx, scope })
      return run({ tx, at: await this.deps.nowIn(tx) })
    })
  }

  private writeOutcome(args: {
    scope: BacklogScope
    receipt: EffectReceiptKey | undefined
    run: (args: { tx: ControlTx; at: string }) => Promise<BacklogWrite>
  }): Promise<BacklogOutcome> {
    return this.write({
      scope: args.scope,
      receipt: args.receipt,
      decode: (result) => backlogOutcomeSchema.parse(result),
      run: async ({ tx, at }) => backlogOutcomeIn({ tx, write: await args.run({ tx, at }) }),
    })
  }

  private write<T extends BacklogItemView | BacklogOutcome>(args: {
    scope: BacklogScope
    receipt: EffectReceiptKey | undefined
    decode: (result: JsonValue) => T
    run: (args: { tx: ControlTx; at: string }) => Promise<T>
  }): Promise<T> {
    return this.deps.store.transact(async (tx) => {
      await requireBacklogIn({ tx, scope: args.scope })
      return onceInReceipt({
        tx,
        receipt: args.receipt,
        decode: args.decode,
        encode: (value): JsonValue => value,
        run: async () => args.run({ tx, at: await this.deps.nowIn(tx) }),
      })
    })
  }
}
