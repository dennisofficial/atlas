import { enterThread, ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'

import type { TurnWake } from './held-turn-wake'

export type PromptWaiter = (queuedAt: string) => void

export class WakePrompts {
  private waiter: PromptWaiter | undefined
  private takenAt: string | undefined
  onWanted: (() => void) | undefined

  get waiting(): PromptWaiter | undefined {
    return this.waiter
  }

  offer(args: { queuedAt: string | undefined; waitingAtRead: PromptWaiter | undefined }): void {
    const { waiter } = this
    if (waiter === undefined || args.queuedAt === undefined) return
    if (args.waitingAtRead !== waiter) return
    if (args.queuedAt === this.takenAt) return
    this.takenAt = args.queuedAt
    waiter(args.queuedAt)
  }

  reset(): void {
    this.waiter = undefined
    this.takenAt = undefined
  }

  async nextBefore(settled: Promise<unknown>): Promise<string | undefined> {
    const prompt = Promise.withResolvers<string | undefined>()
    this.waiter = prompt.resolve
    this.onWanted?.()
    const handleSettled = (): void => prompt.resolve(undefined)
    void settled.then(handleSettled, handleSettled)
    try {
      return await prompt.promise
    } finally {
      this.waiter = undefined
    }
  }
}

type ThreadEntry = Parameters<typeof enterThread>[0] & { signal: AbortSignal }

export const enterWhileWaking = async (args: {
  entry: ThreadEntry
  wake: TurnWake
  prompts: WakePrompts
}): Promise<TurnOutcome> => {
  const { entry, wake, prompts } = args
  let outcome = await enterThread(entry)
  while (wake.inFlight && outcome.status === ETurnStatus.Completed) {
    const queuedAt = await prompts.nextBefore(wake.settled)
    if (queuedAt === undefined || entry.signal.aborted) return outcome
    outcome = await enterThread({ ...entry, resume: false, queuedAt })
  }
  return outcome
}
