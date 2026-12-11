import { beforeEach, describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  EModelWaitCause,
  EProviderFailureKind,
  EWaitEpisodeKind,
  toAccountId,
  toThreadId,
  type WaitEpisodeRef,
} from '@dltech/atlas-core'

import {
  append,
  type FakeAnalytics,
  PROJECT,
  SESSION,
  seed,
  setup,
  USER,
} from './append-hook.fixture'

const EPISODE: WaitEpisodeRef = {
  kind: EWaitEpisodeKind.Credential,
  key: { accountId: toAccountId('acct-secret-1'), providerId: 'anthropic', modelId: 'claude' },
  generation: 2,
}

describe('analytics append hook: model waits', () => {
  let analytics: FakeAnalytics
  let plane: ControlPlane

  beforeEach(() => {
    ;({ analytics, plane } = setup())
  })

  it('maps a model wait and its clearing to product events without the account', async () => {
    const epoch = await seed(plane)
    await append(plane, epoch, [
      {
        type: 'model-waiting',
        waiting: {
          episode: EPISODE,
          cause: EModelWaitCause.Availability,
          providerId: 'anthropic',
          accountId: 'acct-secret-1',
          modelId: 'claude',
          reason: EProviderFailureKind.Quota,
          resetAt: '2026-11-19T13:00:00.000Z',
          affectedThreadIds: [toThreadId('thread-1'), toThreadId('agent-1')],
        },
      },
      { type: 'model-wait-cleared', episode: EPISODE, cause: EModelWaitCause.Availability },
    ])

    expect(analytics.captured).toEqual([
      {
        userId: USER,
        event: 'model_waiting',
        properties: {
          session_id: SESSION,
          project_id: PROJECT,
          cause: EModelWaitCause.Availability,
          episode_kind: EWaitEpisodeKind.Credential,
          provider_id: 'anthropic',
          model_id: 'claude',
          reason: EProviderFailureKind.Quota,
          reset_in_ms: 3_600_000,
          threads: 2,
        },
      },
      {
        userId: USER,
        event: 'model_wait_cleared',
        properties: {
          session_id: SESSION,
          project_id: PROJECT,
          cause: EModelWaitCause.Availability,
          episode_kind: EWaitEpisodeKind.Credential,
          provider_id: 'anthropic',
          model_id: 'claude',
        },
      },
    ])
    expect(JSON.stringify(analytics.captured)).not.toContain('acct-secret-1')
  })

  it('reports a control-plane wait with no reset time', async () => {
    const episode: WaitEpisodeRef = {
      kind: EWaitEpisodeKind.ControlPlane,
      code: 'gateway-down',
      providerId: 'gateway',
      modelId: null,
    }
    const epoch = await seed(plane)
    await append(plane, epoch, [
      {
        type: 'model-waiting',
        waiting: {
          episode,
          cause: EModelWaitCause.ControlPlane,
          providerId: 'gateway',
          accountId: null,
          modelId: null,
          reason: null,
          resetAt: null,
          affectedThreadIds: [toThreadId('thread-1')],
        },
      },
      { type: 'model-wait-cleared', episode, cause: EModelWaitCause.ControlPlane },
    ])

    expect(analytics.captured.map((entry) => entry.properties)).toMatchObject([
      { episode_kind: EWaitEpisodeKind.ControlPlane, reason: null, reset_in_ms: null, threads: 1 },
      { episode_kind: EWaitEpisodeKind.ControlPlane, provider_id: 'gateway', model_id: null },
    ])
  })
})
