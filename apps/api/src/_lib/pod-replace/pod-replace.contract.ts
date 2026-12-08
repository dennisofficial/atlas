import {
  POD_REPLACE_TASK_ID,
  podReplacePayloadSchema,
  type PodReplaceOutput,
  type PodReplacePayload,
} from '@dltech/atlas-jobs/pod-replace'

import type { Task, TaskContract } from '../../_core/ports/job-dispatcher'

export * from '@dltech/atlas-jobs/pod-replace'

export type PodReplaceTask = Task<typeof POD_REPLACE_TASK_ID, PodReplacePayload, PodReplaceOutput>

export const podReplaceTaskContract: TaskContract<PodReplaceTask> = {
  id: POD_REPLACE_TASK_ID,
  schema: podReplacePayloadSchema,
}
