import { describe, expect, it } from 'bun:test'

import type { PodShape } from '@dltech/atlas-core'

import type { Agent37Client, Agent37ResizeArgs, Agent37Resources } from '../agent37-client'
import { grownDiskOf, resizeAgent37Instance } from '../agent37-resize'

const SMALL: PodShape = { vcpus: 2, memoryGb: 4 }
const LARGE: PodShape = { vcpus: 4, memoryGb: 8 }

const clientOf = (resources: Agent37Resources) => {
  const resized: Agent37ResizeArgs[] = []
  const client = {
    get: async ({ id }: { id: string }) => ({
      id,
      status: 'running',
      url: `https://${id}.agent37.app`,
      resources,
    }),
    resize: async (body: Agent37ResizeArgs) => {
      resized.push(body)
      return { id: body.id, status: 'running', url: '' }
    },
  } as unknown as Agent37Client
  return { client, resized }
}

describe('resizeAgent37Instance disk', () => {
  it('caps the disk of a 2 vCPU / 4 GB pod at 60 GB', async () => {
    const { client, resized } = clientOf({ cpu: 2, memory: 4, disk: 40 })

    const outcome = await resizeAgent37Instance({
      client,
      instanceId: 'inst-1',
      shape: SMALL,
      diskGb: 80,
    })

    expect(outcome).toBe('restarted')
    expect(resized).toEqual([{ id: 'inst-1', disk: 60 }])
  })

  it('sends nothing for a 2 vCPU / 4 GB pod already at 60 GB', async () => {
    const { client, resized } = clientOf({ cpu: 2, memory: 4, disk: 60 })

    const outcome = await resizeAgent37Instance({
      client,
      instanceId: 'inst-1',
      shape: SMALL,
      diskGb: 80,
    })

    expect(outcome).toBe('unchanged')
    expect(resized).toEqual([])
  })

  it('sends the whole disk on a larger shape', async () => {
    const { client, resized } = clientOf({ cpu: 4, memory: 8, disk: 40 })

    await resizeAgent37Instance({ client, instanceId: 'inst-1', shape: LARGE, diskGb: 80 })

    expect(resized).toEqual([{ id: 'inst-1', disk: 80 }])
  })

  it('caps the disk to the target shape when the pod grows to a larger one', async () => {
    const { client, resized } = clientOf({ cpu: 2, memory: 4, disk: 40 })

    await resizeAgent37Instance({ client, instanceId: 'inst-1', shape: LARGE, diskGb: 120 })

    expect(resized).toEqual([{ id: 'inst-1', cpu: 4, memory: 8, disk: 100 }])
  })
})

describe('grownDiskOf', () => {
  it('stays undefined when the capped disk is not above the current one', () => {
    expect(grownDiskOf({ current: 60, wanted: 80, maxGb: 60 })).toBeUndefined()
  })

  it('caps a wanted disk at the maximum', () => {
    expect(grownDiskOf({ current: 40, wanted: 80, maxGb: 60 })).toBe(60)
  })
})
