import type { PendingInputsState } from '@dltech/atlas-core'
import { useMemo } from 'react'

import type { PendingRow } from '../store'
import { pendingRowsOf } from './pending-rows'
import type { StagedState } from './staged-messages'

export function usePendingRows(args: {
  pending: PendingInputsState
  staged: Pick<StagedState, 'staged' | 'refused'>
  hiddenInboxIds: ReadonlySet<number>
}): readonly PendingRow[] {
  const { pending, hiddenInboxIds } = args
  const { staged, refused } = args.staged
  return useMemo(
    () => pendingRowsOf({ pending, staged, refused, hiddenInboxIds }),
    [pending, staged, refused, hiddenInboxIds],
  )
}
