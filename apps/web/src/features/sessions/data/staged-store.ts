import { createStagedStore } from '@dltech/atlas-client/session'

import type { StagedMessage } from './queued-messages'

export const {
  stagedOf,
  sentClientIdsOf,
  handledQuickStopsOf,
  rememberHandledQuickStops,
  stage: stageMessage,
  markSendState,
  settle: settleMessages,
  subscribe: subscribeStaged,
} = createStagedStore<StagedMessage>()
