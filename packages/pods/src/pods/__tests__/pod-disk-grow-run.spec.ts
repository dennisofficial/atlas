import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'

import { type PodDiskSweepDeps, runPodDiskGrow } from '../pod-disk-grow-run'
import { EPodDiskResizeRequest } from '../pod-disk-resize-request'
import { factsOf, fakeDeps, podOf } from './pod-disk-grow-run.fixtures'

describe('runPodDiskGrow', () => {
  it('leaves a pod whose disk is under the threshold alone, without reading its session', async () => {
    const { deps, calls } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 13, limitGb: 20 })],
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual([])
  })

  it('waits for a pod in the middle of a tool call', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      facts: async () => factsOf({ state: ESessionStatus.RunningTool }),
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 1,
      nudged: 0,
    })
    expect(calls).toEqual(['facts:pod-1'])
    expect(lines.join('\n')).toContain('running-tool')
  })

  it('waits for a background setup script that runs while the session is idle', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      facts: async () => factsOf({ state: ESessionStatus.Idle, setupRunning: true }),
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 1,
      nudged: 0,
    })
    expect(calls).toEqual(['facts:pod-1'])
    expect(lines.join('\n')).toContain('setup')
  })

  it('grows under a thinking turn, which does not live in the pod', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      facts: async () => factsOf({ state: ESessionStatus.Thinking }),
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 1,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual(['facts:pod-1', 'requestResize:pod-1:40'])
    expect(lines.join('\n')).toContain('requested a disk resize of pod-1 (inst-pod-1) to 40 GB')
  })

  it('grows an urgent pod at once, whatever it is running', async () => {
    const { deps, calls } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 19.5, limitGb: 20 })],
      facts: async () =>
        factsOf({
          state: ESessionStatus.RunningTool,
          setupRunning: true,
          shellsRunning: 3,
          peersPlaced: 1,
        }),
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 1,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual(['requestResize:pod-1:40'])
  })

  it('never calls Agent37 itself: the pod-resize path owns the grow', async () => {
    const order: string[] = []
    const deps: PodDiskSweepDeps = {
      pods: async () => [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      facts: async () => factsOf({ state: ESessionStatus.Idle }),
      requestResize: async () => {
        order.push('requestResize')
        return EPodDiskResizeRequest.Requested
      },
      ceilingNotice: async () => undefined,
      markNudged: async () => undefined,
      log: () => undefined,
    }
    await runPodDiskGrow({ deps, maxGb: 100 })
    expect(order).toEqual(['requestResize'])
  })

  it.each([
    [EPodDiskResizeRequest.AlreadyRequested, 'a disk resize is already requested'],
    [EPodDiskResizeRequest.Redispatched, 'the pending disk resize was sent again'],
    [EPodDiskResizeRequest.NoSession, 'no session for this pod'],
    [EPodDiskResizeRequest.ShapeUnknown, 'the pod size is not known yet'],
  ])('leaves a pod alone and says why when the request answers %s', async (answer, reason) => {
    const starts: string[] = []
    const { deps, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      requestResize: async () => answer,
      started: async ({ sessionId }) => {
        starts.push(sessionId)
      },
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(starts).toEqual([])
    expect(lines.join('\n')).toContain(reason)
  })

  it('reports the pod that restarted for its bigger disk with the size it grew from and to', async () => {
    const starts: Array<{ sessionId: string; diskGbFrom: number; diskGbTo: number }> = []
    const { deps } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      started: async (startedArgs) => {
        starts.push(startedArgs)
      },
    })
    await runPodDiskGrow({ deps, maxGb: 100 })

    expect(starts).toEqual([{ sessionId: 'pod-1', diskGbFrom: 20, diskGbTo: 40 }])
  })

  it('grows a pod whose restart report fails, and says so', async () => {
    const { deps, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      started: async () => {
        throw new Error('posthog is down')
      },
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 1,
      waiting: 0,
      nudged: 0,
    })
    expect(lines.join('\n')).toContain('posthog is down')
  })

  it('skips a pod whose Agent37 metrics are still empty, and says so', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1' })],
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual([])
    expect(lines.join('\n')).toContain('no disk figures yet')
  })

  it('skips a pod whose disk figures are stale, and says so', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [
        {
          podSessionId: 'pod-1',
          instanceId: 'inst-pod-1',
          usedBytes: undefined,
          limitBytes: undefined,
          stale: true,
        },
      ],
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual([])
    expect(lines.join('\n')).toContain('disk figures are stale')
  })

  it('skips a pod whose session the control plane no longer has', async () => {
    const { deps, calls } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 })],
      facts: async () => undefined,
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual(['facts:pod-1'])
  })

  it('leaves a pod already at the biggest disk alone', async () => {
    const { deps, calls } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 92, limitGb: 100, nudgedPercent: 95 })],
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual([])
  })

  it('nudges a pod stuck at the ceiling once its disk passes 85 percent', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 86, limitGb: 100 })],
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 1,
    })
    expect(calls).toEqual(['ceilingNotice:pod-1:85', 'markNudged:inst-pod-1:85'])
    expect(lines.join('\n')).toContain('told pod-1 its disk is at 85% of the 100 GB ceiling')
  })

  it('nudges a pod at the ceiling again at 95 percent, and not before', async () => {
    const quiet = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 94, limitGb: 100, nudgedPercent: 85 })],
    })
    expect(await runPodDiskGrow({ deps: quiet.deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(quiet.calls).toEqual([])
    const loud = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 96, limitGb: 100, nudgedPercent: 85 })],
    })
    expect(await runPodDiskGrow({ deps: loud.deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 1,
    })
    expect(loud.calls).toEqual(['ceilingNotice:pod-1:95', 'markNudged:inst-pod-1:95'])
  })

  it('re-arms the nudge once a ceiling pod falls back under 80 percent', async () => {
    const { deps, calls } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 78, limitGb: 100, nudgedPercent: 95 })],
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual(['markNudged:inst-pod-1:clear'])
  })

  it('keeps the nudge armed when telling the pod fails, so the next run retries it', async () => {
    const { deps, calls, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 86, limitGb: 100 })],
      ceilingNotice: async () => {
        throw new Error('inbox is down')
      },
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 0,
    })
    expect(calls).toEqual(['ceilingNotice:pod-1:85'])
    expect(lines.join('\n')).toContain('inbox is down')
  })

  it('counts the nudge as delivered when recording it fails, and logs it', async () => {
    const { deps, lines } = fakeDeps({
      pods: [podOf({ podSessionId: 'pod-1', usedGb: 86, limitGb: 100 })],
      markNudged: async () => {
        throw new Error('metadata is locked')
      },
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 1,
      grown: 0,
      waiting: 0,
      nudged: 1,
    })
    expect(lines.join('\n')).toContain('metadata is locked')
  })

  it('carries on to the next pod when one fails', async () => {
    const { deps, lines } = fakeDeps({
      pods: [
        podOf({ podSessionId: 'pod-1', usedGb: 17, limitGb: 20 }),
        podOf({ podSessionId: 'pod-2', usedGb: 18, limitGb: 20 }),
      ],
      requestResize: async ({ podSessionId }) => {
        if (podSessionId === 'pod-1') throw new Error('a host move is in flight')
        return EPodDiskResizeRequest.Requested
      },
    })
    expect(await runPodDiskGrow({ deps, maxGb: 100 })).toEqual({
      checked: 2,
      grown: 1,
      waiting: 0,
      nudged: 0,
    })
    expect(lines.join('\n')).toContain('a host move is in flight')
  })
})
