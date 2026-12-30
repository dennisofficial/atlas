import { describe, expect, it } from 'bun:test'

import { readPagesOf } from '../record-pages'
import { liveSlicesOf, readSlicesOf, seqSlicesOf } from '../record-slices'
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

const summaryOver = (args: { createdAt: number; fromSeq: number; throughSeq: number }) => ({
  ...args,
  keepSurvivors: true,
  keepTurns: false,
})

describe('liveSlicesOf', () => {
  const limits = { minSliceSeqs: 250, maxSlices: 4 }

  it('cuts the range after the last summary evenly and reads what it replaced as one more slice', () => {
    const spans = [
      summaryOver({ createdAt: 3_200, fromSeq: 1, throughSeq: 3_000 }),
      summaryOver({ createdAt: 7_400, fromSeq: 3_001, throughSeq: 3_199 }),
      summaryOver({ createdAt: 7_400, fromSeq: 3_201, throughSeq: 7_000 }),
    ]

    expect(
      liveSlicesOf({ afterSeq: 0, throughSeq: 8_000, visibility: { spans }, ...limits }),
    ).toEqual([
      { afterSeq: 0, throughSeq: 7_000 },
      { afterSeq: 7_000, throughSeq: 7_250 },
      { afterSeq: 7_250, throughSeq: 7_500 },
      { afterSeq: 7_500, throughSeq: 7_750 },
      { afterSeq: 7_750, throughSeq: 8_000 },
    ])
  })

  it('reads a short rest beside the range the summary replaced', () => {
    const spans = [summaryOver({ createdAt: 7_050, fromSeq: 1, throughSeq: 7_000 })]

    expect(
      liveSlicesOf({ afterSeq: 0, throughSeq: 7_100, visibility: { spans }, ...limits }),
    ).toEqual([
      { afterSeq: 0, throughSeq: 7_000 },
      { afterSeq: 7_000, throughSeq: 7_100 },
    ])
  })

  it('cuts a thread without a summary like any other range', () => {
    const rewound = {
      createdAt: 510,
      fromSeq: 501,
      throughSeq: 510,
      keepSurvivors: false,
      keepTurns: true,
    }
    for (const spans of [[], [rewound]]) {
      expect(
        liveSlicesOf({ afterSeq: 0, throughSeq: 1_100, visibility: { spans }, ...limits }),
      ).toEqual(seqSlicesOf({ afterSeq: 0, throughSeq: 1_100, ...limits }))
    }
  })

  it('cuts a range without a fully visible event like any other range', () => {
    const spans = [summaryOver({ createdAt: 700, fromSeq: 1, throughSeq: 600 })]

    expect(
      liveSlicesOf({ afterSeq: 0, throughSeq: 600, visibility: { spans }, ...limits }),
    ).toEqual(seqSlicesOf({ afterSeq: 0, throughSeq: 600, ...limits }))
  })

  it('answers one empty slice for an empty range', () => {
    expect(
      liveSlicesOf({ afterSeq: 7, throughSeq: 7, visibility: { spans: [] }, ...limits }),
    ).toEqual([{ afterSeq: 7, throughSeq: 7 }])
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
