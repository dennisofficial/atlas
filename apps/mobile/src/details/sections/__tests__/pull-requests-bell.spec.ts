import { describe, expect, it } from 'bun:test'

import { runBellCommand, type BellApi } from '../pull-requests-bell'

const recordingApi = (): { api: BellApi; calls: unknown[] } => {
  const calls: unknown[] = []
  return {
    calls,
    api: {
      subscribe: async (input) => void calls.push({ subscribe: input }),
      unsubscribe: async (input) => void calls.push({ unsubscribe: input }),
    },
  }
}

describe('runBellCommand', () => {
  it('subscribes to the pull request target', async () => {
    const { api, calls } = recordingApi()
    await runBellCommand({
      api,
      sessionId: 'ses_1',
      command: { name: 'subscribe', provider: 'github.pull-request', target: 'owner/atlas#7' },
    })
    expect(calls).toEqual([
      {
        subscribe: { sessionId: 'ses_1', provider: 'github.pull-request', target: 'owner/atlas#7' },
      },
    ])
  })

  it('unsubscribes by subscription id', async () => {
    const { api, calls } = recordingApi()
    await runBellCommand({
      api,
      sessionId: 'ses_1',
      command: { name: 'unsubscribe', subscriptionId: 'sub_7' },
    })
    expect(calls).toEqual([{ unsubscribe: { sessionId: 'ses_1', subscriptionId: 'sub_7' } }])
  })

  it('lets a failure reach the caller', async () => {
    const api: BellApi = {
      subscribe: async () => {
        throw new Error('offline')
      },
      unsubscribe: async () => undefined,
    }
    const run = runBellCommand({
      api,
      sessionId: 'ses_1',
      command: { name: 'subscribe', provider: 'github.pull-request', target: 'a/b#1' },
    })
    await expect(run).rejects.toThrow('offline')
  })
})
