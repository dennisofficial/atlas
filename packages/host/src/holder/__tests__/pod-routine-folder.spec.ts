import { toThreadId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { podControlOf, type PodControlClient } from '../pod-control'

const THREAD = 'thread-1'

describe('podControlOf().routines.folder', () => {
  it('asks the control plane for the folder of one routine under the session thread', async () => {
    const calls: unknown[] = []
    const folder: PodControlClient['routines']['folder'] = async (args) => {
      calls.push(args)
      return { own: true }
    }
    const client = { routines: { folder } } as unknown as PodControlClient
    const control = podControlOf({ client, threadId: toThreadId(THREAD) })

    expect(await control.routines.folder({ routineId: 'rt_1' })).toEqual({ own: true })
    expect(calls).toEqual([{ threadId: THREAD, routineId: 'rt_1' }])
  })

  it('refuses without a control plane', async () => {
    const control = podControlOf({ client: undefined, threadId: toThreadId(THREAD) })

    await expect(control.routines.folder({ routineId: 'rt_1' })).rejects.toThrow('control plane')
  })
})
