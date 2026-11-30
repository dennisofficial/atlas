import { POD_RESIZE_TASK_ID } from '@dltech/atlas-jobs/pod-resize'
import { describe, expect, it } from 'bun:test'

import {
  JobsProjectDispatcher,
  type AnyTask,
  type JobDispatch,
} from '../../../_core/ports/job-dispatcher'
import { podDiskGrowOf } from '../pod-disk-grow.port'

class RecordingDispatcher extends JobsProjectDispatcher {
  readonly dispatches: { taskId: string; payload: unknown; idempotencyKey: string }[] = []

  async dispatch<TTask extends AnyTask>(args: JobDispatch<TTask>): Promise<{ runId: string }> {
    this.dispatches.push({
      taskId: args.task.id,
      payload: args.payload,
      idempotencyKey: args.idempotencyKey,
    })
    return { runId: 'run_stub' }
  }
}

const sessionOf = (
  over: { podDesiredDiskGb?: number | null; podAppliedGeneration?: number | null } = {},
) =>
  ({
    sessionId: 'pod-1',
    podDesiredDiskGb: over.podDesiredDiskGb ?? 40,
    podSizeGeneration: 3,
    podAppliedGeneration: over.podAppliedGeneration === undefined ? 3 : over.podAppliedGeneration,
    podDesiredVcpus: 4,
    podDesiredMemoryGb: 8,
    podActualVcpus: 4,
    podActualMemoryGb: 8,
    podResizeError: null,
  }) as never

const planeOf = (session: ReturnType<typeof sessionOf> | undefined) => {
  const recorded: { sessionId: string; diskGb: number }[] = []
  return {
    recorded,
    plane: {
      readSession: async () => session,
      recordPodDesired: async (args: { sessionId: string; diskGb: number }) => {
        recorded.push({ sessionId: args.sessionId, diskGb: args.diskGb })
        return 7
      },
    } as never,
  }
}

describe('pod disk grow port', () => {
  it('reports the 100 GB ceiling of the sandbox', () => {
    const { plane } = planeOf(undefined)
    expect(podDiskGrowOf({ plane, dispatcher: new RecordingDispatcher() }).maxGb).toBe(100)
  })

  it('records the desired disk and dispatches a pod resize', async () => {
    const dispatcher = new RecordingDispatcher()
    const { plane, recorded } = planeOf(sessionOf())
    const outcome = await podDiskGrowOf({ plane, dispatcher }).request({
      podSessionId: 'pod-1',
      diskGb: 80,
    })
    expect(outcome).toBe('requested')
    expect(recorded).toEqual([{ sessionId: 'pod-1', diskGb: 80 }])
    expect(dispatcher.dispatches).toHaveLength(1)
    expect(dispatcher.dispatches[0]?.taskId).toBe(POD_RESIZE_TASK_ID)
    expect(dispatcher.dispatches[0]?.payload).toMatchObject({
      sessionId: 'pod-1',
      generation: 7,
      diskGb: 80,
    })
  })

  it('sends a requested size that was never applied again, under the same generation', async () => {
    const dispatcher = new RecordingDispatcher()
    const { plane, recorded } = planeOf(
      sessionOf({ podDesiredDiskGb: 80, podAppliedGeneration: 2 }),
    )
    const outcome = await podDiskGrowOf({ plane, dispatcher }).request({
      podSessionId: 'pod-1',
      diskGb: 80,
    })
    expect(outcome).toBe('redispatched')
    expect(recorded).toEqual([])
    expect(dispatcher.dispatches[0]?.payload).toMatchObject({ generation: 3, diskGb: 80 })
  })

  it('dispatches nothing when that size is already applied', async () => {
    const dispatcher = new RecordingDispatcher()
    const { plane } = planeOf(sessionOf({ podDesiredDiskGb: 80 }))
    const outcome = await podDiskGrowOf({ plane, dispatcher }).request({
      podSessionId: 'pod-1',
      diskGb: 80,
    })
    expect(outcome).toBe('already-requested')
    expect(dispatcher.dispatches).toEqual([])
  })

  it('dispatches nothing for a pod session that does not exist', async () => {
    const dispatcher = new RecordingDispatcher()
    const { plane } = planeOf(undefined)
    const outcome = await podDiskGrowOf({ plane, dispatcher }).request({
      podSessionId: 'pod-1',
      diskGb: 80,
    })
    expect(outcome).toBe('no-session')
    expect(dispatcher.dispatches).toEqual([])
  })
})
