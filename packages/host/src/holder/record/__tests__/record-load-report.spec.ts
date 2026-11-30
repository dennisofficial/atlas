import { describe, expect, it } from 'bun:test'
import { toCallId } from '@dltech/atlas-core'

import { ERecordLoadPath } from '../record-load-meter'
import { RecordCache } from '../record-cache'
import { RecordResumeCache } from '../record-resume'
import {
  THREAD,
  appendSpilled,
  appendTo,
  openThread,
  said,
  transcriptOf,
  type ReadParams,
} from './resume-fixtures'

type Costs = { head: number; read: number; decode: number; blob: number }

const clockedPlane = (args: {
  plane: Awaited<ReturnType<typeof openThread>>['plane']
  costs: Costs
}) => {
  const clock = { now: 0 }
  const plane = new Proxy(args.plane, {
    get: (target, key, receiver) => {
      if (key === 'head') {
        return async (params: Parameters<typeof target.head>[0]) => {
          clock.now += args.costs.head
          return target.head(params)
        }
      }
      if (key === 'readBlob') {
        return async (params: Parameters<typeof target.readBlob>[0]) => {
          clock.now += args.costs.blob
          return target.readBlob(params)
        }
      }
      if (key !== 'readEvents') return Reflect.get(target, key, receiver)
      return async (params: ReadParams) => {
        clock.now += args.costs.read
        if (params.timings !== undefined) params.timings.decodeMs = args.costs.decode
        return target.readEvents({ ...params, timings: undefined })
      }
    },
  })
  return { plane, now: () => clock.now }
}

const COSTS: Costs = { head: 3, read: 50, decode: 20, blob: 7 }

describe('RecordCache load report', () => {
  it('reports a cold fill with the phase times attributed', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })
    const clocked = clockedPlane({ plane, costs: COSTS })

    const { report } = await RecordCache.loadMeasured({
      plane: clocked.plane,
      threadId: THREAD,
      now: clocked.now,
    })

    expect(report).toEqual({
      path: ERecordLoadPath.Cold,
      events: 6,
      pages: 1,
      readMs: 30,
      decodeMs: 20,
      blobMs: 0,
      blobs: 0,
      blobBytes: 0,
      rebuildMs: 0,
      headMs: 3,
    })
  })

  it('reports a hit when the held cache is current and reads no page', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })
    const resume = new RecordResumeCache()
    const clocked = clockedPlane({ plane, costs: COSTS })
    await RecordCache.load({ plane: clocked.plane, threadId: THREAD, resume })

    const { report } = await RecordCache.loadMeasured({
      plane: clocked.plane,
      threadId: THREAD,
      resume,
      now: clocked.now,
    })

    expect(report.path).toBe(ERecordLoadPath.Hit)
    expect(report.pages).toBe(0)
    expect(report.events).toBe(0)
    expect(report.headMs).toBe(3)
    expect(report.readMs).toBe(0)
  })

  it('reports a suffix read of only the new events', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })
    const resume = new RecordResumeCache()
    const clocked = clockedPlane({ plane, costs: COSTS })
    await RecordCache.load({ plane: clocked.plane, threadId: THREAD, resume })
    await appendTo({ plane, epoch, bodies: [said('next'), said('and next')] })

    const { report } = await RecordCache.loadMeasured({
      plane: clocked.plane,
      threadId: THREAD,
      resume,
      now: clocked.now,
    })

    expect(report).toMatchObject({
      path: ERecordLoadPath.Suffix,
      events: 2,
      pages: 1,
      readMs: 30,
      decodeMs: 20,
      headMs: 3,
    })
  })

  it('reports a refill with the wasted suffix read and the full fill', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })
    const resume = new RecordResumeCache()
    const clocked = clockedPlane({ plane, costs: COSTS })
    await RecordCache.load({ plane: clocked.plane, threadId: THREAD, resume })
    await appendTo({ plane, epoch, bodies: [{ type: 'history-rewound', toSeq: 2 }] })

    const { report } = await RecordCache.loadMeasured({
      plane: clocked.plane,
      threadId: THREAD,
      resume,
      now: clocked.now,
    })

    expect(report.path).toBe(ERecordLoadPath.Refill)
    expect(report.pages).toBe(2)
    expect(report.readMs).toBe(60)
    expect(report.decodeMs).toBe(40)
    expect(report.headMs).toBe(6)
  })

  it('times blob fetches and counts their bytes', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: [said('spill the result')] })
    await appendSpilled({
      plane,
      epoch,
      body: {
        type: 'tool-result',
        callId: toCallId('call-1'),
        name: 'bash',
        output: { text: 'x'.repeat(5_000) },
      },
      thresholdBytes: 64,
    })
    const clocked = clockedPlane({ plane, costs: COSTS })

    const { report } = await RecordCache.loadMeasured({
      plane: clocked.plane,
      threadId: THREAD,
      now: clocked.now,
    })

    expect(report.blobs).toBe(1)
    expect(report.blobBytes).toBeGreaterThan(5_000)
    expect(report.blobMs).toBe(7)
  })

  it('measures real decode time inside the plane read', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(400) })
    const timings = { decodeMs: 0 }

    await plane.readEvents({ threadId: THREAD, afterSeq: 0, limit: 1000, visible: true, timings })

    expect(timings.decodeMs).toBeGreaterThan(0)
  })
})
