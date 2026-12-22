import { describe, expect, it } from 'bun:test'
import type { ControlPlane } from '@dltech/atlas-control'
import { type Event, type RecordEventBody, toCallId } from '@dltech/atlas-core'

import { RecordCache } from '../record-cache'
import { openThread, rowOf } from './checkpoint-fixtures'
import { THREAD, answered, appendSpilled, appendTo, said, type ReadParams } from './resume-fixtures'

const CHECKPOINT_AT = 6

const exchange = (label: string): RecordEventBody[] => [said(label), answered(`${label} reply`)]

const isContextRead = (params: ReadParams): boolean =>
  params.visible && params.hiddenTypes === undefined && params.throughSeq === CHECKPOINT_AT

const isSuffixRead = (params: ReadParams): boolean =>
  !params.visible && params.afterSeq === CHECKPOINT_AT

const seeded = async (suffix: readonly RecordEventBody[]) => {
  const { plane, epoch } = await openThread()
  const { events } = await appendTo({
    plane,
    epoch,
    bodies: [...exchange('first'), ...exchange('second'), ...exchange('third')],
  })
  await plane.writeCheckpoint(rowOf({ events, atSeq: CHECKPOINT_AT }))
  await appendTo({ plane, epoch, bodies: suffix })
  return { plane, epoch }
}

const fullWindowLoops = async (plane: ControlPlane): Promise<Event[]> =>
  (await RecordCache.load({ plane, threadId: THREAD, windowed: false })).visibleLoopEvents()

const nextTick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

describe('the model context of a checkpoint claim', () => {
  it('starts reading before the claim has read the suffix past the checkpoint', async () => {
    const { plane } = await seeded(exchange('later'))
    const order: string[] = []
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      if (isContextRead(params)) order.push('context-start')
      const page = await readEvents(params)
      if (!isSuffixRead(params)) return page
      await nextTick()
      order.push('suffix-end')
      return page
    }

    await RecordCache.loadMeasured({ plane, threadId: THREAD })

    expect(order.indexOf('context-start')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('context-start')).toBeLessThan(order.indexOf('suffix-end'))
  })

  it('needs no further read once the claim has returned', async () => {
    const { plane } = await seeded(exchange('later'))
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    await nextTick()
    let reads = 0
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = (params) => {
      reads += 1
      return readEvents(params)
    }

    await cache.loopsReady()

    expect(reads).toBe(0)
    expect(cache.visibleLoopEvents()).toEqual(await fullWindowLoops(plane))
  })

  it('matches a fresh read when the suffix rewinds into the checkpoint', async () => {
    const { plane } = await seeded([
      { type: 'history-rewound', toSeq: 4 },
      ...exchange('after the rewind'),
    ])
    const cache = await RecordCache.load({ plane, threadId: THREAD })

    await cache.loopsReady()

    expect(cache.visibleLoopEvents()).toEqual(await fullWindowLoops(plane))
  })

  it('reads the context again when the early read fails', async () => {
    const { plane } = await seeded(exchange('later'))
    let failed = false
    const readEvents = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      if (isContextRead(params) && !failed) {
        failed = true
        throw new Error('connection reset')
      }
      return readEvents(params)
    }
    const cache = await RecordCache.load({ plane, threadId: THREAD })

    await cache.loopsReady()

    expect(failed).toBe(true)
    expect(cache.visibleLoopEvents()).toEqual(await fullWindowLoops(plane))
  })

  it('resolves a spilled tool output that the early read fetched', async () => {
    const { plane, epoch } = await openThread()
    const output = { text: 'x'.repeat(1002) }
    const asked = await appendTo({ plane, epoch, bodies: [said('ask')] })
    const spilled = await appendSpilled({
      plane,
      epoch,
      body: { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output },
      thresholdBytes: 100,
    })
    const replied = await appendTo({ plane, epoch, bodies: [answered('done')] })
    await plane.writeCheckpoint(
      rowOf({ events: [...asked.events, ...spilled.events, ...replied.events], atSeq: 3 }),
    )
    await appendTo({ plane, epoch, bodies: exchange('later') })

    const cache = await RecordCache.load({ plane, threadId: THREAD })
    await nextTick()
    await cache.loopsReady()

    const results = cache
      .visibleLoopEvents()
      .filter(
        (event): event is Extract<Event, { type: 'tool-result' }> => event.type === 'tool-result',
      )
    expect(results.map((result) => result.output)).toEqual([output])
  })
})
