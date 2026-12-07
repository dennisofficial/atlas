import type { RoutineRunRow } from '@dltech/atlas-protocol'

export const ROUTINE_RUN_OUTCOME_WORD: Record<RoutineRunRow['outcome'], string> = {
  started: 'started',
  'skipped-busy': 'skipped, busy',
  skipped: 'skipped',
  failed: 'failed',
}
