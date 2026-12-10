import { describe, expect, it } from 'bun:test'

import { Agent37Error, type Agent37Client } from '../agent37-client'
import {
  listRetiredAgent37Instances,
  removeRetiredAgent37Instance,
} from '../agent37-instance-sweep'

const listOf = (instances: Agent37Client['list']): Agent37Client =>
  ({ list: instances }) as unknown as Agent37Client

describe('listRetiredAgent37Instances', () => {
  it('returns only instances carrying the retired key, stamping their retire time', async () => {
    const client = listOf(async () => ({
      data: [
        {
          id: 'i-retired',
          status: 'sleeping',
          url: '',
          metadata: { atlasRetiredPodSessionId: 'ses-1', atlasRetiredAt: '1700000000000' },
        },
        {
          id: 'i-legacy',
          status: 'stopped',
          url: '',
          metadata: { atlasRetiredPodSessionId: 'ses-2' },
        },
        {
          id: 'i-live',
          status: 'running',
          url: '',
          metadata: { atlasPodSessionId: 'ses-3' },
        },
        { id: 'i-bare', status: 'running', url: '' },
      ],
    }))

    const retired = await listRetiredAgent37Instances({ client })

    expect(retired).toEqual([
      {
        instanceId: 'i-retired',
        sandboxSessionId: 'ses-1',
        running: false,
        retiredAt: 1_700_000_000_000,
      },
      { instanceId: 'i-legacy', sandboxSessionId: 'ses-2', running: false, retiredAt: undefined },
    ])
  })
})

describe('removeRetiredAgent37Instance', () => {
  it('deletes the instance by id once it is not running', async () => {
    const removed: string[] = []
    const client = {
      get: async () => ({ id: 'i-old', status: 'sleeping', url: '' }),
      remove: async ({ id }: { id: string }) => {
        removed.push(id)
      },
    } as unknown as Agent37Client

    await removeRetiredAgent37Instance({ client, instanceId: 'i-old' })

    expect(removed).toEqual(['i-old'])
  })

  it('leaves a running instance for the sleep pass and does not delete it', async () => {
    const removed: string[] = []
    const client = {
      get: async () => ({ id: 'i-live', status: 'running', url: '' }),
      remove: async ({ id }: { id: string }) => {
        removed.push(id)
      },
    } as unknown as Agent37Client

    await removeRetiredAgent37Instance({ client, instanceId: 'i-live' })

    expect(removed).toEqual([])
  })

  it('counts an instance the provider already deleted as gone', async () => {
    const client = {
      get: async () => ({ id: 'i-old', status: 'sleeping', url: '' }),
      remove: async () => {
        throw new Agent37Error({ status: 404, code: 'not_found', retryable: false })
      },
    } as unknown as Agent37Client

    await removeRetiredAgent37Instance({ client, instanceId: 'i-old' })
  })

  it('surfaces any other refusal so the sweep counts a failure', async () => {
    const client = {
      get: async () => ({ id: 'i-old', status: 'sleeping', url: '' }),
      remove: async () => {
        throw new Agent37Error({ status: 500, code: 'internal', retryable: true })
      },
    } as unknown as Agent37Client

    await expect(
      removeRetiredAgent37Instance({ client, instanceId: 'i-old' }),
    ).rejects.toBeInstanceOf(Agent37Error)
  })
})
