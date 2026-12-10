import { describe, expect, it } from 'bun:test'

import { Agent37Error, liveAgent37Client, type Agent37Client } from '../agent37-client'
import { Agent37StillAttributedError, retireAgent37Instance } from '../agent37-retire'

const clientOf = (args: {
  edit: Agent37Client['edit']
  metadata?: Record<string, string>
}): Agent37Client =>
  ({
    edit: args.edit,
    get: async ({ id }: { id: string }) => ({
      id,
      status: 'waking',
      url: '',
      metadata: args.metadata,
    }),
  }) as unknown as Agent37Client

describe('retireAgent37Instance', () => {
  it('renames the instance, clears its metadata, then marks it retired with the time', async () => {
    const edits: unknown[] = []
    const client = clientOf({
      edit: async (args) => {
        edits.push(args)
        return { id: args.id, status: 'waking', url: '' }
      },
      metadata: { atlasRetiredPodSessionId: 'p-1' },
    })

    await retireAgent37Instance({
      client,
      instanceId: 'i-old',
      podSessionId: 'p-1',
      at: 1_700_000_000_000,
    })

    expect(edits).toEqual([
      { id: 'i-old', name: 'atlas-retired-p-1', metadata: null },
      {
        id: 'i-old',
        metadata: { atlasRetiredPodSessionId: 'p-1', atlasRetiredAt: '1700000000000' },
      },
    ])
  })

  it('fails while the instance still carries its pod key, so the task retries', async () => {
    const client = clientOf({
      edit: async (args) => ({ id: args.id, status: 'waking', url: '' }),
      metadata: { atlasPodSessionId: 'p-1', atlasRetiredPodSessionId: 'p-1' },
    })

    await expect(
      retireAgent37Instance({ client, instanceId: 'i-old', podSessionId: 'p-1' }),
    ).rejects.toBeInstanceOf(Agent37StillAttributedError)
  })

  it('counts an instance that is already gone as retired', async () => {
    const client = clientOf({
      edit: async () => {
        throw new Agent37Error({ status: 404, code: 'not_found', retryable: false })
      },
    })

    await retireAgent37Instance({ client, instanceId: 'i-old', podSessionId: 'p-1' })
  })

  it('surfaces any other refusal so the task retries', async () => {
    const client = clientOf({
      edit: async () => {
        throw new Agent37Error({ status: 500, code: 'internal', retryable: true })
      },
    })

    await expect(
      retireAgent37Instance({ client, instanceId: 'i-old', podSessionId: 'p-1' }),
    ).rejects.toBeInstanceOf(Agent37Error)
  })

  it('sends only the fields it was given on the PATCH', async () => {
    const bodies: unknown[] = []
    const client = liveAgent37Client({
      apiKey: 'sk_live_1',
      fetch: (async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)))
        return new Response(JSON.stringify({ id: 'ab12', status: 'running', url: '' }), {
          status: 200,
        })
      }) as unknown as typeof fetch,
    })

    await client.edit({ id: 'ab12', name: 'atlas-retired-p-1', metadata: null })
    await client.edit({ id: 'ab12', metadata: { atlasPodSessionId: 'p-1' } })

    expect(bodies).toEqual([
      { name: 'atlas-retired-p-1', metadata: null },
      { metadata: { atlasPodSessionId: 'p-1' } },
    ])
  })
})
