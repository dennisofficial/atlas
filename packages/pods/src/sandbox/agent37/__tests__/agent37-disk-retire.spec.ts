import { describe, expect, it } from 'bun:test'

import type { Agent37Client, Agent37Instance } from '../agent37-client'
import { agent37DiskOf } from '../agent37-disk'
import { retireAgent37Instance } from '../agent37-retire'

const mergingClientOf = (initial: Agent37Instance): Agent37Client => {
  let stored: Agent37Instance = initial
  const edit: Agent37Client['edit'] = async ({ name, metadata }) => {
    stored = {
      ...stored,
      ...(name === undefined ? {} : { name }),
      metadata: metadata === null ? {} : { ...stored.metadata, ...metadata },
    }
    return { ...stored }
  }
  return {
    list: async () => ({ data: [{ ...stored }] }),
    get: async () => ({ ...stored }),
    metrics: async () => {
      throw new Error('no metrics')
    },
    edit,
  } as unknown as Agent37Client
}

describe('disk sweep against a replace', () => {
  it('leaves a retired instance unattributed when the nudge lands after the retire', async () => {
    const client = mergingClientOf({
      id: 'i-old',
      status: 'running',
      url: '',
      metadata: { atlasPodSessionId: 'p-1' },
    })
    const disk = agent37DiskOf({ client })

    const [listed] = await disk.runningPods()
    await retireAgent37Instance({ client, instanceId: 'i-old', podSessionId: 'p-1' })
    await disk.markNudged({ instanceId: listed?.instanceId ?? '', percent: 85 })

    const after = await client.get({ id: 'i-old' })
    expect(after.metadata?.atlasPodSessionId).toBeUndefined()
    expect(await disk.runningPods()).toEqual([])
  })

  it('reads a cleared nudge as no nudge', async () => {
    const client = mergingClientOf({
      id: 'i-1',
      status: 'running',
      url: '',
      metadata: { atlasPodSessionId: 'p-1', atlasDiskNudgedPercent: '85' },
    })
    const disk = agent37DiskOf({ client })

    await disk.markNudged({ instanceId: 'i-1', percent: undefined })

    const [pod] = await disk.runningPods()
    expect(pod?.nudgedPercent).toBeUndefined()
  })
})
