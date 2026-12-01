import { describe, expect, it } from 'bun:test'
import { ControlPlane } from '@dltech/atlas-control'
import { type Event, type RecordEventBody, toCallId } from '@dltech/atlas-core'

import { ERecordLoadPath } from '../record-load-meter'
import { RecordCache } from '../record-cache'
import { openThread, rowOf } from './checkpoint-fixtures'
import { THREAD, answered, appendSpilled, appendTo, said } from './resume-fixtures'

const instruction = (key: string): RecordEventBody => ({
  type: 'context-loaded',
  slot: 'project',
  key,
  content: 'house rules',
})

const exchange = (label: string): RecordEventBody[] => [said(label), answered(`${label} reply`)]

const textOf = (event: Event): string => {
  if (event.type === 'user-said') return event.text
  if (event.type === 'assistant-said') {
    return event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(' ')
  }
  return event.type
}

const textsOf = (cache: RecordCache): string[] => cache.visibleLoopEvents().map(textOf)

const seededWithCheckpoint = async () => {
  const { plane, store, epoch } = await openThread()
  const { events } = await appendTo({
    plane,
    epoch,
    bodies: [
      instruction('CLAUDE.md'),
      ...exchange('first'),
      ...exchange('second'),
      ...exchange('dropped'),
      ...exchange('dropped again'),
    ],
  })
  await plane.writeCheckpoint(rowOf({ events, atSeq: 5 }))
  return { plane, store, epoch, events }
}

const fullWindowLoops = async (plane: ControlPlane): Promise<Event[]> =>
  (await RecordCache.load({ plane, threadId: THREAD, windowed: false })).visibleLoopEvents()

describe('RecordCache reloaded after a rewind off a checkpoint', () => {
  it('keeps the checkpoint prefix in the model context once', async () => {
    const { plane, epoch } = await seededWithCheckpoint()
    const { cache, report } = await RecordCache.loadMeasured({ plane, threadId: THREAD })
    expect(report.path).toBe(ERecordLoadPath.Checkpoint)
    expect(report.checkpointAtSeq).toBe(5)

    const rewound = await appendTo({
      plane,
      epoch,
      bodies: [{ type: 'history-rewound', toSeq: 5 }],
    })
    cache.extend({ events: rewound.events, head: rewound.head })
    await cache.reloadAfterEdit()

    const asked = await appendTo({ plane, epoch, bodies: [said('new question')] })
    cache.extend({ events: asked.events, head: asked.head })

    const texts = textsOf(cache)
    expect(texts.filter((text) => text === 'first')).toHaveLength(1)
    expect(texts.filter((text) => text === 'new question')).toHaveLength(1)
    expect(texts).not.toContain('dropped')
    expect(
      cache.visibleLoopEvents().filter((event) => event.type === 'context-loaded'),
    ).toHaveLength(1)
    expect(cache.visibleLoopEvents()).toEqual(await fullWindowLoops(plane))
  })

  it('keeps the prefix through a second rewind and reload', async () => {
    const { plane, epoch } = await seededWithCheckpoint()
    const cache = await RecordCache.load({ plane, threadId: THREAD })

    const first = await appendTo({
      plane,
      epoch,
      bodies: [{ type: 'history-rewound', toSeq: 5 }],
    })
    cache.extend({ events: first.events, head: first.head })
    await cache.reloadAfterEdit()

    const asked = await appendTo({ plane, epoch, bodies: [said('new question')] })
    cache.extend({ events: asked.events, head: asked.head })

    const second = await appendTo({
      plane,
      epoch,
      bodies: [{ type: 'history-rewound', toSeq: 11 }],
    })
    cache.extend({ events: second.events, head: second.head })
    await cache.reloadAfterEdit()

    expect(textsOf(cache).filter((text) => text === 'first')).toHaveLength(1)
    expect(textsOf(cache)).not.toContain('dropped')
    expect(cache.visibleLoopEvents()).toEqual(await fullWindowLoops(plane))
  })

  it('keeps a spilled prefix output resolvable across an eager rewind', async () => {
    const { plane, epoch } = await openThread()
    const output = { text: 'x'.repeat(1002) }
    const askedFirst = await appendTo({ plane, epoch, bodies: [said('ask')] })
    const spilled = await appendSpilled({
      plane,
      epoch,
      body: { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output },
      thresholdBytes: 100,
    })
    const replied = await appendTo({ plane, epoch, bodies: [answered('done')] })
    await plane.writeCheckpoint(
      rowOf({ events: [...askedFirst.events, ...spilled.events, ...replied.events], atSeq: 3 }),
    )
    await appendTo({ plane, epoch, bodies: exchange('later') })

    const cache = await RecordCache.load({ plane, threadId: THREAD })
    await cache.loopsReady()

    const rewound = await appendTo({
      plane,
      epoch,
      bodies: [{ type: 'history-rewound', toSeq: 3 }],
    })
    cache.extend({ events: rewound.events, head: rewound.head })
    await cache.reloadAfterEdit()

    const askedAgain = await appendTo({ plane, epoch, bodies: [said('new question')] })
    cache.extend({ events: askedAgain.events, head: askedAgain.head })

    const results = cache
      .visibleLoopEvents()
      .filter(
        (event): event is Extract<Event, { type: 'tool-result' }> => event.type === 'tool-result',
      )
    expect(results).toHaveLength(1)
    expect(results[0]?.output).toEqual(output)
    expect(textsOf(cache)).not.toContain('later')
    expect(textsOf(cache).filter((text) => text === 'new question')).toHaveLength(1)
    expect(cache.visibleLoopEvents()).toEqual(await fullWindowLoops(plane))
  })

  it('prepends the lazy context once and keeps visibility when the base follows', async () => {
    const { plane } = await seededWithCheckpoint()
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    const reference = await fullWindowLoops(plane)

    await cache.loopsReady()
    const afterContext = cache.visibleLoopEvents()
    await cache.ready()

    expect(afterContext.map(textOf)).toEqual(reference.map(textOf))
    expect(cache.visibleLoopEvents()).toEqual(reference)
    expect(cache.windowEvents().map((event) => event.seq)).toEqual(
      Array.from({ length: 9 }, (_, index) => index + 1),
    )
  })
})
