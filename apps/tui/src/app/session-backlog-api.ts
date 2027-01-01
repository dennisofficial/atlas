import type { ApiClient } from '@dltech/atlas-api-router'
import type {
  BacklogListInput,
  BacklogListOutput,
  BacklogReadInput,
  BacklogReadOutput,
} from '@dltech/atlas-protocol'

import type { Guarded } from './session-guard'

export type SessionBacklogApi = {
  backlogList(input: BacklogListInput): Promise<BacklogListOutput>
  backlogRead(input: BacklogReadInput): Promise<BacklogReadOutput>
}

export const sessionBacklogApiOf = (args: {
  api: ApiClient
  guarded: Guarded
}): SessionBacklogApi => ({
  backlogList: (input) => args.guarded(() => args.api.backlog.list.query(input)),
  backlogRead: (input) => args.guarded(() => args.api.backlog.read.query(input)),
})
