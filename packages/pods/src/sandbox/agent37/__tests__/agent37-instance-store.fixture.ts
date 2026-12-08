import type { Db } from '@dltech/atlas-db'

export type InstanceRow = {
  id: string
  podSessionId: string | null
  sandboxInstanceId: string | null
  sandboxStatus: string | null
  sandboxStatusAt: Date | null
  sandboxStatusReason: string | null
  contextRestorePendingAt?: Date | null
}

type Predicate = (row: InstanceRow) => boolean

type Condition = Predicate | { kind: 'and' | 'or'; exprs: Condition[] }

const holds = (condition: Condition, row: InstanceRow): boolean => {
  if (typeof condition === 'function') return condition(row)
  const results = condition.exprs.map((expr) => holds(expr, row))
  return condition.kind === 'or' ? results.some(Boolean) : results.every(Boolean)
}

const columnOf = <T>(read: (row: InstanceRow) => T) => ({
  eq:
    (value: T): Predicate =>
    (row) =>
      read(row) === value,
  lt:
    (value: Date): Predicate =>
    (row) => {
      const actual = read(row)
      return actual instanceof Date && actual.getTime() < value.getTime()
    },
  isNull: (): Predicate => (row) => read(row) === null,
})

const columns = {
  id: columnOf((row) => row.id),
  podSessionId: columnOf((row) => row.podSessionId),
  sandboxStatusAt: columnOf((row) => row.sandboxStatusAt),
  sandboxInstanceId: columnOf((row) => row.sandboxInstanceId),
}

type Filter = { id?: string; podSessionId?: string } | ((session: typeof columns) => Condition)

const matcherOf = (filter: Filter): Predicate =>
  typeof filter === 'function'
    ? (row) => holds(filter(columns), row)
    : (row) =>
        (filter.id === undefined || row.id === filter.id) &&
        (filter.podSessionId === undefined || row.podSessionId === filter.podSessionId)

export type Announcement = { channel: string; payload: string }

type Statement = { text: string; values: unknown[] }

const sqlOf = (
  strings: TemplateStringsArray,
  ...values: unknown[]
): { returnsRow: () => { build: () => Statement } } => ({
  returnsRow: () => ({ build: () => ({ text: strings.join('?'), values }) }),
})

export const fakeInstanceDb = (args: {
  rows: InstanceRow[]
  beforeUpdate?: (rows: InstanceRow[]) => void
  announcements?: Announcement[]
}): Db => {
  const first = async (filter: {
    id?: string
    podSessionId?: string
  }): Promise<InstanceRow | null> => args.rows.find(matcherOf(filter)) ?? null
  const session = {
    first,
    where: (filter: Filter) => ({
      updateAndCount: async (values: Partial<InstanceRow>) => {
        args.beforeUpdate?.(args.rows)
        const matched = args.rows.filter(matcherOf(filter))
        for (const row of matched) Object.assign(row, values)
        return matched.length
      },
    }),
  }
  const tx = {
    orm: { public: { Session: session } },
    raw: { sql: sqlOf },
    query: async (statement: Statement) => {
      args.announcements?.push({
        channel: String(statement.values[0]),
        payload: String(statement.values[1]),
      })
      return [{ sent: '' }]
    },
  }
  return {
    orm: { public: { Session: session } },
    transaction: async (run: (inner: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as Db
}

export const instanceRowOf = (overrides: Partial<InstanceRow> = {}): InstanceRow => ({
  id: 'session-1',
  podSessionId: null,
  sandboxInstanceId: null,
  sandboxStatus: null,
  sandboxStatusAt: null,
  sandboxStatusReason: null,
  ...overrides,
})
