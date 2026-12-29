import type { Attachment } from '@dltech/atlas-core'
import { createStagedStore, type StagedStore } from '@dltech/atlas-client/session'

export type StagedMessage = { clientId: string; text: string; attachments: readonly Attachment[] }

export type SessionStagedStore = StagedStore<StagedMessage>

export const createSessionStagedStore = (): SessionStagedStore => createStagedStore<StagedMessage>()
