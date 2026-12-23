import { beforeEach, describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import { ERunFailureKind } from '@dltech/atlas-core'

import { append, type FakeAnalytics, seed, setup } from './append-hook.fixture'

describe('analytics append hook: failed turns', () => {
  let analytics: FakeAnalytics
  let plane: ControlPlane

  beforeEach(() => {
    ;({ analytics, plane } = setup())
  })

  it('names the provider code of a failure, and drops one that reads like prose', async () => {
    const epoch = await seed(plane)
    const failure = { kind: ERunFailureKind.Other, message: 'flagged', statusCode: 400 }
    await append(plane, epoch, [
      { type: 'run-failed', failure: { ...failure, providerCode: 'cyber_policy' } },
      { type: 'run-failed', failure: { ...failure, providerCode: 'see https://host/secret' } },
      { type: 'run-failed', failure },
    ])

    expect(analytics.captured.map((entry) => entry.properties.provider_code)).toEqual([
      'cyber_policy',
      null,
      null,
    ])
  })
})
