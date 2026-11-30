import { describe, expect, it } from 'bun:test'
import { EPodResizeNotice } from '@dltech/atlas-core'

import { runPodResize } from '../pod-resize-run'
import { depsOf, payload, sessionOf } from './pod-resize-fixture'

const SMALL_SHAPE = { podDesiredVcpus: 2, podDesiredMemoryGb: 4 }

describe('runPodResize disk limit', () => {
  it('caps a stored disk above the target shape before it asks the provider', async () => {
    const { deps, resizes } = depsOf({
      session: async () => sessionOf({ ...SMALL_SHAPE, podDesiredDiskGb: 80 }),
    })

    await runPodResize({ payload: { ...payload, vcpus: 2, memoryGb: 4, diskGb: 80 }, deps })

    expect(resizes).toEqual([
      { sandboxSessionId: 'session-a', shape: { vcpus: 2, memoryGb: 4 }, diskGb: 60 },
    ])
  })

  it('keeps a stored disk the target shape can hold', async () => {
    const { deps, resizes } = depsOf({
      session: async () => sessionOf({ podDesiredDiskGb: 80 }),
    })

    await runPodResize({ payload: { ...payload, diskGb: 80 }, deps })

    expect(resizes).toEqual([
      { sandboxSessionId: 'session-a', shape: { vcpus: 4, memoryGb: 16 }, diskGb: 80 },
    ])
  })

  it('names the disk it sent in the interrupt and in the failure notice', async () => {
    const { deps, started, notices, heldIds } = depsOf({
      session: async () => sessionOf({ ...SMALL_SHAPE, podDesiredDiskGb: 80 }),
      resize: async () => {
        throw new Error('agent37 said no')
      },
    })
    heldIds.add('session-a')

    await runPodResize({
      payload: { ...payload, vcpus: 2, memoryGb: 4, diskGb: 80 },
      deps,
    }).catch(() => undefined)

    expect(started).toEqual([
      { sessionId: 'session-a', vcpus: 2, memoryGb: 4, diskGb: 60, generation: 2 },
    ])
    expect(notices).toEqual([
      {
        sessionId: 'session-a',
        notice: {
          vcpus: 2,
          memoryGb: 4,
          diskGb: 60,
          generation: 2,
          outcome: EPodResizeNotice.Failed,
          error: 'agent37 said no',
        },
      },
    ])
  })
})
