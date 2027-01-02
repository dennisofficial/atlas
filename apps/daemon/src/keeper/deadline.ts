import { EffectsUnknownError } from '@dltech/atlas-protocol/engine'

export const KEEPER_DEADLINE_MS = 30_000
export const START_DEADLINE_MS = 60_000
export const EPOCH_DEADLINE_MS = 10_000
export const SYNC_DEADLINE_MS = 10_000
export const SHUTDOWN_DEADLINE_MS = 15_000

export class KeeperSilentError extends EffectsUnknownError {
  constructor(deadlineMs: number) {
    super(`the keeper did not answer within ${deadlineMs}ms`)
  }
}

export const answeredWithin = <T>(args: {
  answered: Promise<T>
  deadlineMs?: number | undefined
}): Promise<T> => {
  const { answered, deadlineMs } = args
  if (deadlineMs === undefined) return answered
  return new Promise((resolve, reject) => {
    const expiry = setTimeout(() => reject(new KeeperSilentError(deadlineMs)), deadlineMs)
    void answered.then(resolve, reject).finally(() => clearTimeout(expiry))
  })
}
