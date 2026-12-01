import { describe, expect, it } from 'bun:test'
import type { ControlSessionRow } from '@dltech/atlas-control'
import type { PodResizePayload } from '@dltech/atlas-jobs/pod-resize'

import {
  EPodDiskResizeRequest,
  requestPodDiskResize,
  type PodDiskResizeRequestDeps,
} from '../pod-disk-resize-request'

type SizeRow = Pick<
  ControlSessionRow,
  | 'podActualVcpus'
  | 'podActualMemoryGb'
  | 'podDesiredVcpus'
  | 'podDesiredMemoryGb'
  | 'podDesiredDiskGb'
  | 'podResizeError'
  | 'podSizeGeneration'
  | 'podAppliedGeneration'
>

const rowOf = (over: Partial<SizeRow> = {}): ControlSessionRow =>
  ({
    podActualVcpus: 4,
    podActualMemoryGb: 16,
    podDesiredVcpus: null,
    podDesiredMemoryGb: null,
    podDesiredDiskGb: null,
    podResizeError: null,
    podSizeGeneration: 0,
    podAppliedGeneration: null,
    ...over,
  }) as ControlSessionRow

const rigOf = (args: { row: ControlSessionRow | undefined; failDispatch?: boolean }) => {
  const desired: Array<{ sessionId: string; vcpus: number; memoryGb: number; diskGb?: number }> = []
  const dispatched: Array<{ payload: PodResizePayload; idempotencyKey: string }> = []
  const deps: PodDiskResizeRequestDeps = {
    plane: {
      readSession: async () => args.row,
      recordPodDesired: async (desiredArgs) => {
        desired.push({
          sessionId: desiredArgs.sessionId,
          vcpus: desiredArgs.vcpus,
          memoryGb: desiredArgs.memoryGb,
          ...(desiredArgs.diskGb === undefined ? {} : { diskGb: desiredArgs.diskGb }),
        })
        return 7
      },
    },
    dispatch: async (dispatch) => {
      if (args.failDispatch === true) throw new Error('trigger.dev is down')
      dispatched.push(dispatch)
    },
  }
  return { deps, desired, dispatched }
}

describe('requestPodDiskResize', () => {
  it('records the desired size at the shape the pod runs and dispatches one resize', async () => {
    const { deps, desired, dispatched } = rigOf({ row: rowOf() })

    const answer = await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })

    expect(answer).toBe(EPodDiskResizeRequest.Requested)
    expect(desired).toEqual([{ sessionId: 'pod-a', vcpus: 4, memoryGb: 16, diskGb: 40 }])
    expect(dispatched).toEqual([
      {
        payload: { sessionId: 'pod-a', generation: 7, vcpus: 4, memoryGb: 16, diskGb: 40 },
        idempotencyKey: 'pod-resize:pod-a:7',
      },
    ])
  })

  it('caps a disk above what a 2 vCPU / 4 GB pod holds at 60 GB', async () => {
    const { deps, desired, dispatched } = rigOf({
      row: rowOf({ podActualVcpus: 2, podActualMemoryGb: 4, podDesiredDiskGb: 40 }),
    })

    const answer = await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 80 })

    expect(answer).toBe(EPodDiskResizeRequest.Requested)
    expect(desired).toEqual([{ sessionId: 'pod-a', vcpus: 2, memoryGb: 4, diskGb: 60 }])
    expect(dispatched[0]?.payload.diskGb).toBe(60)
  })

  it('asks for nothing when a 2 vCPU / 4 GB pod already has its 60 GB', async () => {
    const { deps, desired, dispatched } = rigOf({
      row: rowOf({
        podActualVcpus: 2,
        podActualMemoryGb: 4,
        podDesiredVcpus: 2,
        podDesiredMemoryGb: 4,
        podDesiredDiskGb: 60,
        podSizeGeneration: 7,
        podAppliedGeneration: 7,
      }),
    })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 80 })).toBe(
      EPodDiskResizeRequest.AlreadyRequested,
    )
    expect(desired).toEqual([])
    expect(dispatched).toEqual([])
  })

  it('keeps 80 GB for a pod on a larger shape', async () => {
    const { deps, desired } = rigOf({ row: rowOf() })

    await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 80 })

    expect(desired).toEqual([{ sessionId: 'pod-a', vcpus: 4, memoryGb: 16, diskGb: 80 }])
  })

  it('falls back to the desired shape when the pod never reported its actual one', async () => {
    const { deps, desired } = rigOf({
      row: rowOf({
        podActualVcpus: null,
        podActualMemoryGb: null,
        podDesiredVcpus: 8,
        podDesiredMemoryGb: 32,
      }),
    })

    await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })

    expect(desired).toEqual([{ sessionId: 'pod-a', vcpus: 8, memoryGb: 32, diskGb: 40 }])
  })

  it('never guesses a shape the pod does not know', async () => {
    const { deps, desired, dispatched } = rigOf({
      row: rowOf({ podActualVcpus: null, podActualMemoryGb: null }),
    })

    const answer = await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })

    expect(answer).toBe(EPodDiskResizeRequest.ShapeUnknown)
    expect(desired).toEqual([])
    expect(dispatched).toEqual([])
  })

  it('answers no-session for a pod the control plane no longer has', async () => {
    const { deps, dispatched } = rigOf({ row: undefined })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).toBe(
      EPodDiskResizeRequest.NoSession,
    )
    expect(dispatched).toEqual([])
  })

  it('does not request a disk the pod already asked for and applied', async () => {
    const { deps, desired, dispatched } = rigOf({
      row: rowOf({
        podDesiredVcpus: 4,
        podDesiredMemoryGb: 16,
        podDesiredDiskGb: 40,
        podSizeGeneration: 7,
        podAppliedGeneration: 7,
      }),
    })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).toBe(
      EPodDiskResizeRequest.AlreadyRequested,
    )
    expect(desired).toEqual([])
    expect(dispatched).toEqual([])
  })

  it('sends the pending resize again with the same generation and key', async () => {
    const { deps, desired, dispatched } = rigOf({
      row: rowOf({
        podDesiredVcpus: 8,
        podDesiredMemoryGb: 32,
        podDesiredDiskGb: 40,
        podSizeGeneration: 7,
        podAppliedGeneration: 6,
      }),
    })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).toBe(
      EPodDiskResizeRequest.Redispatched,
    )
    expect(desired).toEqual([])
    expect(dispatched).toEqual([
      {
        payload: { sessionId: 'pod-a', generation: 7, vcpus: 8, memoryGb: 32, diskGb: 40 },
        idempotencyKey: 'pod-resize:pod-a:7',
      },
    ])
  })

  it('sends the pending resize again when no generation was ever applied', async () => {
    const { deps, dispatched } = rigOf({
      row: rowOf({
        podDesiredVcpus: 4,
        podDesiredMemoryGb: 16,
        podDesiredDiskGb: 80,
        podSizeGeneration: 1,
      }),
    })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).toBe(
      EPodDiskResizeRequest.Redispatched,
    )
    expect(dispatched).toHaveLength(1)
  })

  it('does not send a pending resize again when its shape was never recorded', async () => {
    const { deps, dispatched } = rigOf({
      row: rowOf({ podDesiredDiskGb: 40, podSizeGeneration: 7, podAppliedGeneration: 6 }),
    })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).toBe(
      EPodDiskResizeRequest.AlreadyRequested,
    )
    expect(dispatched).toEqual([])
  })

  it('requests a bigger disk than the one already asked for', async () => {
    const { deps, dispatched } = rigOf({ row: rowOf({ podDesiredDiskGb: 40 }) })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 80 })).toBe(
      EPodDiskResizeRequest.Requested,
    )
    expect(dispatched).toHaveLength(1)
  })

  it('requests a disk again when the earlier resize failed', async () => {
    const { deps, dispatched } = rigOf({
      row: rowOf({ podDesiredDiskGb: 40, podResizeError: 'no capacity' }),
    })

    expect(await requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).toBe(
      EPodDiskResizeRequest.Requested,
    )
    expect(dispatched).toHaveLength(1)
  })

  it('lets a dispatch failure through, so the caller can retry on its next run', async () => {
    const { deps } = rigOf({ row: rowOf(), failDispatch: true })

    await expect(requestPodDiskResize({ deps, podSessionId: 'pod-a', diskGb: 40 })).rejects.toThrow(
      'trigger.dev is down',
    )
  })
})
