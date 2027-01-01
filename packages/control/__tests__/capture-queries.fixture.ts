import pg from 'pg'

export type CapturedQuery = { text: string; values: readonly unknown[] }

type Explainer = {
  query: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>
}

export const statementReadingPrStates = (queries: readonly CapturedQuery[]): CapturedQuery => {
  const found = queries.find(
    (query) =>
      query.text.includes('"GithubPrState"') && query.text.trimStart().startsWith('SELECT'),
  )
  if (found === undefined) throw new Error('digest view statement not found')
  return found
}

export const indexScanOn = (index: string): RegExp =>
  new RegExp(`Index (Only )?Scan (using|on) "${index}"`)

export const explainedPlanOf = async (args: {
  pool: Explainer
  query: CapturedQuery
}): Promise<string> => {
  const { rows } = await args.pool.query(`EXPLAIN ${args.query.text}`, [...args.query.values])
  return rows.map((row) => String((row as { 'QUERY PLAN': string })['QUERY PLAN'])).join('\n')
}

export const captureQueries = (): { stop: () => CapturedQuery[] } => {
  const prototype = pg.Client.prototype as unknown as { query: (...args: unknown[]) => unknown }
  const original = prototype.query
  const queries: CapturedQuery[] = []
  prototype.query = function (this: unknown, ...args: unknown[]) {
    const first = args[0]
    const text = typeof first === 'string' ? first : (first as { text?: unknown } | undefined)?.text
    const bound =
      typeof first === 'string' ? args[1] : (first as { values?: unknown } | undefined)?.values
    if (typeof text === 'string')
      queries.push({ text, values: (bound as unknown[] | undefined) ?? [] })
    return Reflect.apply(original, this, args)
  }
  return {
    stop: () => {
      prototype.query = original
      return queries
    },
  }
}
