import { createStagedStore } from '@dltech/atlas-client/session'

import type { StagedSend } from './staged-send'

export const stagedStore = createStagedStore<StagedSend>()
