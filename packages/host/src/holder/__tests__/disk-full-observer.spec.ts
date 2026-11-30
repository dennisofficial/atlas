import { describe, expect, it } from 'bun:test'

import {
  ECallStatus,
  type CallOp,
  type CallResult,
  type PodSample as ProtocolSample,
} from '@dltech/atlas-protocol'

import type { EventFrame, RemoteHello } from '../../calls/remote-calls'
import { DISK_GROW_THROTTLE_MS, DiskFullObserver } from '../disk-full-observer'
import { FakeClock } from './rig-fakes'

const GIB = 2 ** 30

const sampleOf = (over: Partial<ProtocolSample> = {}): ProtocolSample => ({
  at: 0,
  cpuPercent: 0,
  ramBytes: 0,
  ramLimitBytes: null,
  throttled: false,
  oomKills: 0,
  diskUsedBytes: 10 * GIB,
  diskLimitBytes: 40 * GIB,
  diskUsedInodes: 100_000,
  diskInodeLimit: 2_621_440,
  ...over,
})

const inodesGone = (): ProtocolSample =>
  sampleOf({ diskUsedBytes: 29 * GIB, diskUsedInodes: 2_600_000 })

class FakeCalls {
  readonly listeners = new Set<(frame: EventFrame) => void>()
  readonly readyListeners = new Set<(hello: RemoteHello) => void>()
  readonly ops: CallOp['op'][] = []

  onEvent(listener: (frame: EventFrame) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  onReady(listener: (hello: RemoteHello) => void): () => void {
    this.readyListeners.add(listener)
    return () => {
      this.readyListeners.delete(listener)
    }
  }

  invoke(args: { key: string; op: CallOp }): Promise<CallResult> {
    this.ops.push(args.op.op)
    if (args.op.op === 'metrics.subscribe') {
      return Promise.resolve({
        status: ECallStatus.Ok,
        op: 'metrics.subscribe',
        value: { samples: [] },
      })
    }
    if (args.op.op === 'metrics.unsubscribe') {
      return Promise.resolve({ status: ECallStatus.Ok, op: 'metrics.unsubscribe', value: null })
    }
    return Promise.reject(new Error(`unexpected op ${args.op.op}`))
  }

  ack(): Promise<void> {
    return Promise.resolve()
  }

  emit(sample: ProtocolSample): void {
    for (const listener of [...this.listeners]) {
      listener({ kind: 'event', event: { type: 'metrics.sample', sample } })
    }
  }

  ready(): void {
    for (const listener of [...this.readyListeners]) listener({ bootId: 'boot-1', restart: true })
  }
}

const rigOf = (args: { maxGb?: number; failure?: Error } = {}) => {
  const clock = new FakeClock()
  const calls = new FakeCalls()
  const requests: { podSessionId: string; diskGb: number }[] = []
  const observer = new DiskFullObserver({
    remoteCalls: calls,
    podSessionId: 'pod-1',
    timers: clock,
    grow: {
      maxGb: args.maxGb ?? 100,
      request: async (request) => {
        if (args.failure !== undefined) throw args.failure
        requests.push(request)
        return 'requested'
      },
    },
  })
  return { clock, calls, requests, observer }
}

describe('DiskFullObserver', () => {
  it('subscribes to the samples when it starts', async () => {
    const { calls, observer } = rigOf()
    observer.start()
    await observer.settled()
    expect(calls.ops).toEqual(['metrics.subscribe'])
  })

  it('requests a double disk on the first full sample', async () => {
    const { calls, requests, observer } = rigOf()
    observer.start()
    calls.emit(inodesGone())
    await observer.settled()
    expect(requests).toEqual([{ podSessionId: 'pod-1', diskGb: 80 }])
  })

  it('judges an ENOSPC mark by the pod clock, not the host clock', async () => {
    const { clock, calls, requests, observer } = rigOf()
    clock.current = 10_000_000
    observer.start()
    calls.emit(
      sampleOf({ at: 500_000, diskUsedBytes: Math.round(29.6 * GIB), diskFullAt: 480_000 }),
    )
    await observer.settled()
    expect(requests).toEqual([{ podSessionId: 'pod-1', diskGb: 80 }])
  })

  it('requests a double disk for a recent ENOSPC at 74% of the bytes', async () => {
    const { clock, calls, requests, observer } = rigOf()
    clock.current = 500_000
    observer.start()
    calls.emit(
      sampleOf({ at: 500_000, diskUsedBytes: Math.round(29.6 * GIB), diskFullAt: 480_000 }),
    )
    await observer.settled()
    expect(requests).toEqual([{ podSessionId: 'pod-1', diskGb: 80 }])
  })

  it('requests nothing for a stale ENOSPC mark', async () => {
    const { clock, calls, requests, observer } = rigOf()
    clock.current = 1_000_000
    observer.start()
    calls.emit(
      sampleOf({ at: 1_000_000, diskUsedBytes: Math.round(29.6 * GIB), diskFullAt: 100_000 }),
    )
    await observer.settled()
    expect(requests).toEqual([])
  })

  it('cannot size a grow from an ENOSPC mark without disk figures', async () => {
    const { clock, calls, requests, observer } = rigOf()
    clock.current = 500_000
    observer.start()
    calls.emit(
      sampleOf({
        at: 500_000,
        diskUsedBytes: undefined,
        diskLimitBytes: undefined,
        diskFullAt: 499_000,
      }),
    )
    await observer.settled()
    expect(requests).toEqual([])
  })

  it('requests nothing for a sample that is not full', async () => {
    const { calls, requests, observer } = rigOf()
    observer.start()
    calls.emit(sampleOf())
    calls.emit(sampleOf({ diskUsedBytes: 29.6 * GIB }))
    calls.emit(sampleOf({ diskUsedBytes: undefined, diskLimitBytes: undefined }))
    await observer.settled()
    expect(requests).toEqual([])
  })

  it('requests once for repeated full samples within the throttle window', async () => {
    const { clock, calls, requests, observer } = rigOf()
    observer.start()
    calls.emit(inodesGone())
    await observer.settled()
    clock.current += DISK_GROW_THROTTLE_MS - 1
    calls.emit(inodesGone())
    await observer.settled()
    expect(requests).toHaveLength(1)
  })

  it('requests again once the throttle window passed', async () => {
    const { clock, calls, requests, observer } = rigOf()
    observer.start()
    calls.emit(inodesGone())
    await observer.settled()
    clock.current += DISK_GROW_THROTTLE_MS
    calls.emit(inodesGone())
    await observer.settled()
    expect(requests).toHaveLength(2)
  })

  it('requests nothing at the size ceiling', async () => {
    const { calls, requests, observer } = rigOf()
    observer.start()
    calls.emit(sampleOf({ diskUsedBytes: 99 * GIB, diskLimitBytes: 100 * GIB }))
    await observer.settled()
    expect(requests).toEqual([])
  })

  it('caps the request at the ceiling', async () => {
    const { calls, requests, observer } = rigOf()
    observer.start()
    calls.emit(sampleOf({ diskUsedBytes: 59 * GIB, diskLimitBytes: 60 * GIB }))
    await observer.settled()
    expect(requests).toEqual([{ podSessionId: 'pod-1', diskGb: 100 }])
  })

  it('survives a failing request and keeps observing', async () => {
    const { calls, observer } = rigOf({ failure: new Error('trigger down') })
    observer.start()
    calls.emit(inodesGone())
    await observer.settled()
    expect(calls.listeners.size).toBe(1)
  })

  it('subscribes again when the daemon link is ready again', async () => {
    const { calls, observer } = rigOf()
    observer.start()
    await observer.settled()
    calls.ready()
    await observer.settled()
    expect(calls.ops).toEqual(['metrics.subscribe', 'metrics.subscribe'])
  })

  it('unsubscribes and ignores samples after it stops', async () => {
    const { calls, requests, observer } = rigOf()
    observer.start()
    await observer.settled()
    observer.stop()
    calls.emit(inodesGone())
    await observer.settled()
    expect(calls.ops).toEqual(['metrics.subscribe', 'metrics.unsubscribe'])
    expect(requests).toEqual([])
    expect(calls.listeners.size).toBe(0)
    expect(calls.readyListeners.size).toBe(0)
  })
})
