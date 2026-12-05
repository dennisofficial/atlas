import { describe, expect, it } from 'bun:test'

import { readPagesOf } from '../record-pages'
import { THREAD, appendTo, openThread, said, transcriptOf } from './resume-fixtures'

describe('readPagesOf', () => {
  it('asks for the next page before it decodes the one it holds', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })
    const order: string[] = []
    const read = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      order.push(`read after ${params.afterSeq}`)
      const page = await read(params)
      const decodeLater = page.decodeLater
      if (decodeLater === undefined) return page
      return {
        ...page,
        decodeLater: () => {
          order.push(`decode after ${params.afterSeq}`)
          return decodeLater()
        },
      }
    }

    const events = await readPagesOf({
      plane,
      threadId: THREAD,
      afterSeq: 0,
      visible: true,
      pageSize: 2,
      onPage: async () => undefined,
    })

    expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5, 6])
    expect(order).toEqual([
      'read after 0',
      'read after 2',
      'decode after 0',
      'read after 4',
      'decode after 2',
      'decode after 4',
    ])
  })

  it('stops at the through seq and leaves the page it asked ahead for unused', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: [...transcriptOf(4), said('later')] })
    const pages: number[] = []

    const events = await readPagesOf({
      plane,
      threadId: THREAD,
      afterSeq: 0,
      visible: true,
      pageSize: 2,
      throughSeq: 3,
      onPage: async (page) => {
        pages.push(page.length)
      },
    })

    expect(events.map((event) => event.seq)).toEqual([1, 2, 3])
    expect(pages).toEqual([2, 1])
  })

  it('surfaces a failing onPage and swallows the read it had started ahead', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })

    await expect(
      readPagesOf({
        plane,
        threadId: THREAD,
        afterSeq: 0,
        visible: true,
        pageSize: 2,
        onPage: async () => {
          throw new Error('blob store down')
        },
      }),
    ).rejects.toThrow('blob store down')
  })

  it('surfaces a read it started ahead that fails while the page before it is handled', async () => {
    const { plane, epoch } = await openThread()
    await appendTo({ plane, epoch, bodies: transcriptOf(6) })
    const read = plane.readEvents.bind(plane)
    plane.readEvents = async (params) => {
      if (params.afterSeq > 0) throw new Error('database gone')
      return await read(params)
    }
    const unhandled: unknown[] = []
    const handleUnhandledRejection = (reason: unknown): void => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', handleUnhandledRejection)
    try {
      const reading = readPagesOf({
        plane,
        threadId: THREAD,
        afterSeq: 0,
        visible: true,
        pageSize: 2,
        onPage: () => new Promise((resolve) => setTimeout(resolve, 10)),
      })

      await expect(reading).rejects.toThrow('database gone')
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', handleUnhandledRejection)
    }
  })
})
