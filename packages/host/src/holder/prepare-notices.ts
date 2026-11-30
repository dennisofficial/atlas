import { ESetupPhase, setupPhasesOfState, type EventDraft } from '@dltech/atlas-core'

import type { BootNotice } from './ports'
import type { SessionRecord } from './record/record-adapter'

const BOOT_CONTEXT_KEY = 'boot'

export const bootDraftOf = (notice: BootNotice): EventDraft => ({
  type: 'context-loaded',
  slot: notice.slot,
  key: BOOT_CONTEXT_KEY,
  content: notice.content,
})

export const setupNoticesOf = (record: SessionRecord): ReadonlySet<ESetupPhase> =>
  setupPhasesOfState(record.eventCache().hostState())
