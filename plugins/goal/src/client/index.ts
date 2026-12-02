import type { ClientSlot } from '@dltech/atlas-plugin-sdk'

import { goalEntries } from './entries'

export { goalEntries, goalEntriesAt, goalNoticeOf } from './entries'

export const goalClient: ClientSlot = {
  hooks: [],
  entryFolds: [goalEntries],
}
