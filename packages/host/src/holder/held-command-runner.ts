import type { InboxEntry } from '@dltech/atlas-core'

import type { HeldObservation } from './held-observation'

type ReleaseInvalidation = Pick<HeldObservation, 'invalidateRelease'>

export const commandRunnerOf = (args: {
  run(entries: readonly InboxEntry[]): Promise<boolean>
  observation(): ReleaseInvalidation | undefined
}): ((entries: readonly InboxEntry[]) => Promise<boolean>) => {
  const { run, observation } = args
  return async (entries) => {
    try {
      return await run(entries)
    } catch (error: unknown) {
      observation()?.invalidateRelease()
      throw error
    }
  }
}
