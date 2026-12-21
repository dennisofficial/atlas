import { ERepoTracking } from '@dltech/atlas-core'
import { beforeEach, describe, expect, it, mock } from 'bun:test'

import {
  identifyRepoTracker,
  loadRepoTracking,
  repoTrackingSnapshot,
  resetRepoTracking,
} from '../../sessions/repo-tracking-source'
import { memorySyncKv } from '../sync-kv'

const kv = memorySyncKv()
const resets: string[] = []

mock.module('../device-sync-kv', () => ({ deviceSyncKv: () => kv }))
mock.module('../../thread/session/warm-session-rows', () => ({
  warmSessionRowsOf: () => undefined,
  resetWarmSessionRows: () => resets.push('rows'),
}))

const { clearWarmCaches } = await import('../clear-warm-caches')

const api = {
  github: {
    repoTracking: {
      query: async ({ repos }: { repos: string[] }) => ({
        repos: repos.map((repo) => ({ repoFullName: repo, tracking: ERepoTracking.Polled })),
      }),
    },
    dismissAppInstallNotice: { mutate: async () => undefined },
  },
}

beforeEach(() => {
  resetRepoTracking()
})

describe('clearWarmCaches', () => {
  it('empties the warm kv store and resets held session rows', () => {
    kv.set({ key: 'session-rows:u1', value: '[]' })
    kv.set({ key: 'models:u1', value: '{}' })
    clearWarmCaches()
    expect(kv.get('session-rows:u1')).toBeNull()
    expect(kv.get('models:u1')).toBeNull()
    expect(resets).toEqual(['rows'])
  })

  it('drops the polling coverage of the signed-out user', async () => {
    identifyRepoTracker('u1')
    await loadRepoTracking({ api, repos: ['owner/repo'] })
    expect(repoTrackingSnapshot().identity).toBe('u1')
    expect(repoTrackingSnapshot().spans['owner/repo']).toHaveLength(1)

    clearWarmCaches()

    expect(repoTrackingSnapshot().identity).toBeNull()
    expect(repoTrackingSnapshot().spans).toEqual({})
  })
})
