import { describe, expect, it } from 'bun:test'

import { readPagesOf } from '../record-pages'
import { readSlicesOf, seqSlicesOf } from '../record-slices'
import { THREAD, appendTo, openThread, transcriptOf } from './resume-fixtures'

describe('seqSlicesOf', () => {
  it('keeps a short range in one slice', () => {
    expect(seqSlicesOf({ afterSeq: 10, throughSeq: 200, minSliceSeqs: 250, maxSlices: 4 })).toEqual(
      [{ afterSeq: 10, throughSeq: 200 }],
    )
  })

  it('splits a long range into contiguous slices up to the cap', () => {
    expect(
      seqSlicesOf({ afterSeq: 400, throughSeq: 1415, minSliceSeqs: 250, maxSlices: 4 }),
    ).toEqual([
      { afterSeq: 400, throughSeq: 654 },
      { afterSeq: 654, throughSeq: 908 },
      { afterSeq: 908, throughSeq: 1162 },
      { afterSeq: 1162, throughSeq: 1415 },
    ])
    expect(seqSlicesOf({ afterSeq: 0, throughSeq: 600, minSliceSeqs: 250, maxSlices: 4 })).toEqual([
      { afterSeq: 0, throughSeq: 200 },
      { afterSeq: 200, throughSeq: 400 },
      { afterSeq: 400, throughSeq: 600 },
    ])
  })

  it('answers one empty slice for an empty range', () => {
    expect(seqSlicesOf({ afterSeq: 7, throughSeq: 7, minSliceSeqs: 250, maxSlices: 4 })).toEqual([
      { afterSeq: 7, throughSeq: 7 },
    ])
  })
})

describe('readSlicesOf', () => {
  it('reads the slices at once and returns the same events as one paged read', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(24) })
    const paged = await readPagesOf({
      plane,
      threadId: THREAD,
      afterSeq: 2,
      visible: true,
      pageSize: 3,
      throughSeq: 21,
      onPage: async () => undefined,
    })
    const read = plane.readEvents.bind(plane)
    let inFlight = 0
    let mostInFlight = 0
    const asked: { afterSeq: number; throughSeq: number | undefined }[] = []
    plane.readEvents = async (params) => {
      asked.push({ afterSeq: params.afterSeq, throughSeq: params.throughSeq })
      inFlight += 1
      mostInFlight = Math.max(mostInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return await read(params)
    }

    const sliced = await readSlicesOf({
      plane,
      threadId: THREAD,
      afterSeq: 2,
      throughSeq: 21,
      visible: true,
      pageSize: 3,
      minSliceSeqs: 5,
      onPage: async () => undefined,
    })

    expect(sliced.map((event) => event.seq)).toEqual(paged.map((event) => event.seq))
    expect(sliced.map((event) => event.seq)).toEqual(
      Array.from({ length: 19 }, (_, index) => index + 3),
    )
    expect(mostInFlight).toBe(4)
    expect(asked.every((ask) => ask.throughSeq !== undefined && ask.throughSeq <= 21)).toBe(true)
  })

  it('surfaces a failing slice', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(12) })
    const read = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      if (params.afterSeq >= 6) throw new Error('database gone')
      return await read(params)
    }

    await expect(
      readSlicesOf({
        plane,
        threadId: THREAD,
        afterSeq: 0,
        throughSeq: 12,
        visible: true,
        pageSize: 2,
        minSliceSeqs: 3,
        onPage: async () => undefined,
      }),
    ).rejects.toThrow('database gone')
  })
})
