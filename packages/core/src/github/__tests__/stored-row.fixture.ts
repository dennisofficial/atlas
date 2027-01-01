import type { PrFoldState } from '../pr-fold-state'
import { foldStateOfStoredPr, storedPrColumnsOf } from '../pr-stored'

export function throughStoredRow(state: PrFoldState | null): PrFoldState | null {
  if (state === null || state.pull === null) return state

  const columns = storedPrColumnsOf(state)
  if (columns === null) return state

  return {
    ...foldStateOfStoredPr({
      ...columns,
      repoFullName: state.repoFullName,
      prNumber: state.prNumber,
      version: state.version,
    }),
    checks: state.checks,
  }
}
