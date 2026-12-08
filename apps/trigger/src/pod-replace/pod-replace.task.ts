import { schemaTask } from '@trigger.dev/sdk'
import type { PodReplaceOutput, PodReplacePayload } from '@dltech/atlas-jobs/pod-replace'
import { POD_REPLACE_TASK_ID, podReplacePayloadSchema } from '@dltech/atlas-jobs/pod-replace'
import { runPodReplace } from '@dltech/atlas-pods'
import '../init'
import { buildPodReplaceGraph } from './pod-replace-graph'

const POD_REPLACE_MAX_ATTEMPTS = 5

export async function runPodReplaceTask(payload: PodReplacePayload): Promise<PodReplaceOutput> {
  const { deps } = buildPodReplaceGraph()
  return runPodReplace({ deps, ...payload })
}

export const podReplaceTask = schemaTask({
  id: POD_REPLACE_TASK_ID,
  schema: podReplacePayloadSchema,
  retry: { maxAttempts: POD_REPLACE_MAX_ATTEMPTS },
  run: (payload) => runPodReplaceTask(payload),
})
