import { schemaTask } from '@trigger.dev/sdk'
import type { PodResizeOutput, PodResizePayload } from '@dltech/atlas-jobs/pod-resize'
import { POD_RESIZE_TASK_ID, podResizePayloadSchema } from '@dltech/atlas-jobs/pod-resize'
import { failureText, POD_RESIZE_MAX_DURATION_SECONDS, runPodResize } from '@dltech/atlas-pods'
import '../init'
import { buildPodResizeGraph } from './pod-resize-graph'

const POD_RESIZE_MAX_ATTEMPTS = 3

export async function runPodResizeTask(
  payload: PodResizePayload,
  attempt: { number: number },
): Promise<PodResizeOutput> {
  const { deps } = buildPodResizeGraph()
  return runPodResize({
    payload,
    deps,
    finalAttempt: attempt.number >= POD_RESIZE_MAX_ATTEMPTS,
  })
}

export const podResizeTask = schemaTask({
  id: POD_RESIZE_TASK_ID,
  schema: podResizePayloadSchema,
  retry: { maxAttempts: POD_RESIZE_MAX_ATTEMPTS },
  maxDuration: POD_RESIZE_MAX_DURATION_SECONDS,
  run: (payload, { ctx }) => runPodResizeTask(payload, ctx.attempt),
  onFailure: async ({ payload, error }) => {
    const { deps } = buildPodResizeGraph()
    await deps.recordFailed({
      sessionId: payload.sessionId,
      generation: payload.generation,
      error: failureText(error),
    })
  },
})
