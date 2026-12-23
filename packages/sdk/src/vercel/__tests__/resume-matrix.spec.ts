import { expect, test } from 'bun:test'

import { expectRebuildAtEveryFrame, framesOf, messagesOf } from './resume-fixture'
import { matrixOptions, matrixRows } from './resume-matrix-rows'

test('a multi-turn log rebuilds from every frame', async () => {
  const frames = await expectRebuildAtEveryFrame({ rows: matrixRows, options: matrixOptions })
  expect(frames.length).toBeGreaterThan(40)
})

test('a reconnect against a grown store matches an uninterrupted read of all rows', async () => {
  const partial = matrixRows.slice(0, 21)
  const prefixFrames = await framesOf({ rows: partial, options: matrixOptions })
  const expected = await messagesOf(await framesOf({ rows: matrixRows, options: matrixOptions }))
  for (const [index, frame] of prefixFrames.entries()) {
    const prefix = await messagesOf(prefixFrames.slice(0, index + 1))
    prefix.pop()
    const replay = await messagesOf(
      await framesOf({ rows: matrixRows, options: matrixOptions, resumeFrom: frame.id }),
    )
    expect({ index, rebuilt: [...prefix, ...replay] }).toEqual({ index, rebuilt: expected })
  }
})
