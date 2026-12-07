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

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const checkedWaitMs = (waitMs: number): number => {
  if (!Number.isInteger(waitMs) || waitMs < 1 || waitMs > 25_000) {
    throw new RangeError(`an advisory lock wait must be 1..25000 ms, got ${waitMs}`)
  }
  return waitMs
}

export async function lockAdvisoryXact(args: {
  tx: Tx
  key: string
  waitMs?: number | undefined
  attempts?: number | undefined
  sleep?: ((ms: number) => Promise<void>) | undefined
}): Promise<void> {
  const waitMs = checkedWaitMs(args.waitMs ?? DEFAULT_WAIT_MS)
  const attempts = args.attempts ?? DEFAULT_ATTEMPTS
  const sleep = args.sleep ?? pause
  const tx = args.tx
  await tx.execute(
    tx.raw.sql`SELECT set_config('lock_timeout', ${`${waitMs}ms`}, true)`.affectedCount().build(),
  )
  await tx.execute(tx.raw.sql`SAVEPOINT atlas_advisory_lock`.affectedCount().build())
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await tx.execute(
        tx.raw.sql`SELECT pg_advisory_xact_lock(hashtextextended(${args.key}, 0))`
          .affectedCount()
          .build(),
      )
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
