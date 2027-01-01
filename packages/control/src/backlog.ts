import {
  type BacklogActor,
  type BacklogChange,
  type BacklogEntry,
  type BacklogItem,
  type BacklogPlace,
  backlogRefusalText,
  EBacklogState,
  isClosedBacklogState,
  type JsonValue,
  OPEN_BACKLOG_STATES,
  refusalHolderOf,
} from '@dltech/atlas-core'
import {
  type BacklogEntryView,
  type BacklogItemView,
  type BacklogListOutput,
  type BacklogOutcome,
  type BacklogReadOutput,
  backlogItemViewSchema,
  backlogOutcomeSchema,
} from '@dltech/atlas-protocol'

import { claimBacklogItemIn } from './backlog-claim-ops'
import { addBacklogItemIn, type BacklogDraft, changeBacklogItemIn } from './backlog-ops'
import { type BacklogNames, EBacklogOrder } from './backlog-port'
import { type BacklogStartRequest, startBacklogItemIn } from './backlog-start-ops'
import { type BacklogScope, type BacklogWrite, requireBacklogIn } from './backlog-tx-helpers'
import { onceInReceipt } from './effect-receipts'
import type { ControlStorePort, ControlTx, EffectReceiptKey } from './port'

export const BACKLOG_LIST_LIMIT = 200

const SEARCH_WORDS = 8

type Written = { by: BacklogActor; receipt?: EffectReceiptKey | undefined }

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

const present = (ids: readonly (string | null)[]): string[] => [
  ...new Set(ids.filter((id) => id !== null)),
]

const namesOf = (args: {
  tx: ControlTx
  items: readonly BacklogItem[]
  entries?: readonly BacklogEntry[] | undefined
}): Promise<BacklogNames> =>
  args.tx.readBacklogNames({
    sessionIds: present([...args.items, ...(args.entries ?? [])].map((row) => row.sessionId)),
    routineIds: present(args.items.map((item) => item.routineId)),
  })

const titleIn = (names: BacklogNames, sessionId: string | null): string | null =>
  sessionId === null ? null : (names.sessions.get(sessionId) ?? null)

const namedIn = (names: BacklogNames, item: Pick<BacklogItem, 'sessionId' | 'routineId'>) => ({
  holderTitle: titleIn(names, item.sessionId),
  routineName: item.routineId === null ? null : (names.routines.get(item.routineId) ?? null),
})

const outcomeOf = async (args: { tx: ControlTx; write: BacklogWrite }): Promise<BacklogOutcome> => {
  const { tx, write } = args
  const names = await namesOf({ tx, items: [write.item] })
  const item = { ...write.item, ...namedIn(names, write.item) }
  if (write.ok) return { ok: true, item }
  const { refusal } = write
  const sessionId = refusalHolderOf({ refusal, item })
  const title = sessionId === null ? null : ((await tx.readSession({ sessionId }))?.title ?? null)
  return {
    ok: false,
    refusal: refusal.kind,
    message: backlogRefusalText({ refusal, item, holderTitle: title }),
    holder: sessionId === null ? null : { sessionId, title },
    item,
  }
}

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
      const names = await namesOf({ tx, items })
      const summaries = items.map(({ problem: _problem, evidence: _evidence, ...item }) => ({
        ...item,
        ...namedIn(names, item),
      }))
      return { items: summaries, total }
    })
  }

  async read(request: BacklogScope & { number: number }): Promise<BacklogReadOutput | undefined> {
    const { projectId, number } = request
    return this.deps.store.transact(async (tx) => {
      await requireBacklogIn({ tx, scope: request })
      const item = await tx.readBacklogItem({ projectId, number })
      if (item === undefined) return undefined
      const entries = await tx.readBacklogEntries({ projectId, number })
      const names = await namesOf({ tx, items: [item], entries })
      const views = entries.map(
        (entry): BacklogEntryView => ({
          ...entry,
          sessionTitle: titleIn(names, entry.sessionId),
        }),
      )
      return { item: { ...item, ...namedIn(names, item) }, entries: views }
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
        return { ...item, ...namedIn(await namesOf({ tx, items: [item] }), item) }
      },
    })
  }

  async change(
    request: BacklogScope &
      Written & {
        number: number
        changes: readonly BacklogChange[]
        place?: BacklogPlace | undefined
      },
  ): Promise<BacklogOutcome> {
    const { receipt, number, changes, place, by, ...scope } = request
    return this.writeOutcome({
      scope,
      receipt,
      run: ({ tx, at }) => changeBacklogItemIn({ tx, scope, number, changes, place, by, at }),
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

  async start(
    request: BacklogScope & BacklogStartRequest & { by: BacklogActor },
  ): Promise<{ outcome: BacklogOutcome; modelRef: string | null }> {
    const { userId, projectId, by, ...start } = request
    const scope = { userId, projectId }
    return this.deps.store.transact(async (tx) => {
      await requireBacklogIn({ tx, scope })
      const at = await this.deps.nowIn(tx)
      const { write, modelRef } = await startBacklogItemIn({ tx, scope, request: start, by, at })
      return { outcome: await outcomeOf({ tx, write }), modelRef }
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
      run: async ({ tx, at }) => outcomeOf({ tx, write: await args.run({ tx, at }) }),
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
