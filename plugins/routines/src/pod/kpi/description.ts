import { MAX_KPIS } from '@dltech/atlas-core'

export const ROUTINE_KPI_DESCRIPTION = [
  `Keep the numbers a routine is judged by: at most ${MAX_KPIS} per routine, shown on its page.`,
  'In a run of a routine, pass no routineId: it is this routine. Anywhere else, pass routineId.',
  '- list reads each KPI with its latest value.',
  '- define adds one: pass key (a slug such as ci-minutes), label, better (lower or higher), and optionally unit, target and points, a list of {at, value} that moves earlier history in (at is an ISO date).',
  '- record stores the value you measured now: pass key and value. One value per session: record again to correct it.',
  '- change edits label, unit, better or target of a key; a null target removes it.',
  '- remove deletes a KPI and its history for good.',
  'Record a measured value only; leave out one you could not measure.',
].join(' ')
