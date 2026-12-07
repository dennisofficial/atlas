import type { Tx } from './client'
import { databaseErrorCode } from './errors'

export class AdvisoryLockTimeoutError extends Error {
  constructor(readonly key: string) {
    super(`the advisory lock for ${key} stayed taken`)
    this.name = 'AdvisoryLockTimeoutError'
  }
}

const WAIT_GAVE_UP = new Set(['55P03', '57014'])
const DEFAULT_WAIT_MS = 5_000
const DEFAULT_ATTEMPTS = 4
const RETRY_PAUSE_MS = 250
const MAX_TOTAL_WAIT_MS = 24_000

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const checkWaitBudget = (args: { waitMs: number; attempts: number }): void => {
  if (!Number.isInteger(args.waitMs) || args.waitMs < 1) {
    throw new RangeError(`an advisory lock wait must be a positive whole ms, got ${args.waitMs}`)
  }
  if (!Number.isInteger(args.attempts) || args.attempts < 1) {
    throw new RangeError(`an advisory lock needs at least one attempt, got ${args.attempts}`)
  }
  if (args.waitMs * args.attempts > MAX_TOTAL_WAIT_MS) {
    throw new RangeError(
      `an advisory lock may wait ${MAX_TOTAL_WAIT_MS} ms in total, got ${args.attempts} x ${args.waitMs} ms`,
    )
  }
}

const currentLockTimeout = async (tx: Tx): Promise<string> => {
  const rows = await tx.query(
    tx.raw.sql`SELECT current_setting('lock_timeout') AS value`
      .returnsRow({ value: 'pg/text@1' })
      .build(),
  )
  return rows[0]?.value ?? '0'
}

const setLockTimeout = async (args: { tx: Tx; value: string }): Promise<void> => {
  await args.tx.execute(
    args.tx.raw.sql`SELECT set_config('lock_timeout', ${args.value}, true)`.affectedCount().build(),
  )
}

export async function lockAdvisoryXact(args: {
  tx: Tx
  key: string
  waitMs?: number | undefined
  attempts?: number | undefined
  sleep?: ((ms: number) => Promise<void>) | undefined
}): Promise<void> {
  const waitMs = args.waitMs ?? DEFAULT_WAIT_MS
  const attempts = args.attempts ?? DEFAULT_ATTEMPTS
  checkWaitBudget({ waitMs, attempts })
  const sleep = args.sleep ?? pause
  const tx = args.tx
  const previousLockTimeout = await currentLockTimeout(tx)
  await setLockTimeout({ tx, value: `${waitMs}ms` })
  await tx.execute(tx.raw.sql`SAVEPOINT atlas_advisory_lock`.affectedCount().build())
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await tx.execute(
        tx.raw.sql`SELECT pg_advisory_xact_lock(hashtextextended(${args.key}, 0))`
          .affectedCount()
          .build(),
      )
      await setLockTimeout({ tx, value: previousLockTimeout })
      return
    } catch (error) {
      const code = databaseErrorCode(error)
      if (code === undefined || !WAIT_GAVE_UP.has(code)) throw error
      if (attempt === attempts) break
      await tx.execute(
        tx.raw.sql`ROLLBACK TO SAVEPOINT atlas_advisory_lock`.affectedCount().build(),
      )
      await sleep(RETRY_PAUSE_MS)
    }
  }
  throw new AdvisoryLockTimeoutError(args.key)
}
