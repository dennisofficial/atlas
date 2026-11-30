import { describe, expect, it } from 'bun:test'

import { EPodDiskGrowOutcome, growPodDisk } from '../pod-disk-grow-run'
import { factsOf, fakeDeps, podOf } from './pod-disk-grow-run.fixtures'

import { ESessionStatus } from '@dltech/atlas-core'

describe('growPodDisk', () => {
  it('reports the decision a single pod earns on its own', async () => {
    const { deps } = fakeDeps({
      pods: [],
      facts: async () => factsOf({ state: ESessionStatus.WaitingToRetry }),
    })
    expect(
      await growPodDisk({
        deps,
        pod: podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 }),
        maxGb: 100,
      }),
    ).toEqual({ outcome: EPodDiskGrowOutcome.Grown, diskGb: 40 })
  })

  it('asks for no more than the pod shape holds', async () => {
    const { deps } = fakeDeps({ pods: [], facts: async () => factsOf({}) })
    expect(
      await growPodDisk({
        deps,
        pod: podOf({ podSessionId: 'pod-1', usedGb: 34, limitGb: 40, maxGb: 60 }),
        maxGb: 100,
      }),
    ).toEqual({ outcome: EPodDiskGrowOutcome.Grown, diskGb: 60 })
  })

  it('nudges a pod at its shape ceiling instead of growing it', async () => {
    const { deps, calls } = fakeDeps({ pods: [], facts: async () => factsOf({}) })
    expect(
      await growPodDisk({
        deps,
        pod: podOf({ podSessionId: 'pod-1', usedGb: 54, limitGb: 60, maxGb: 60 }),
        maxGb: 100,
      }),
    ).toEqual({ outcome: EPodDiskGrowOutcome.Nudged, diskGb: 60, percent: 85 })
    expect(calls).toEqual(['ceilingNotice:pod-1:85', 'markNudged:inst-pod-1:85'])
  })
})
