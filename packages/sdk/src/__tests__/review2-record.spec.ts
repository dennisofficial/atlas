import { expect, test } from 'bun:test'
import { recordEventSchema } from '@dltech/atlas-core'

import { chainOfRows } from '../record-chain'
import { recordLogOf } from '../record-log'
import { user } from '../vercel/__tests__/resume-fixture'

const rows = (): readonly unknown[] =>
  chainOfRows({
    schema: recordEventSchema,
    rows: [user(1).event, user(2).event, user(3).event] as never,
  }).rows

test('a history suffix detects a persisted predecessor mismatch rather than silently rewriting it', () => {
  const stored = rows()
  const suffix = stored
    .slice(1)
    .map((row, index) => (index === 1 ? { ...(row as object), prevHash: '1'.repeat(64) } : row))
  expect(() => recordLogOf({ schema: recordEventSchema, events: suffix, after: 1 })).toThrow()
})

test('a history suffix detects a broken sequence rather than closing the gap', () => {
  const stored = rows()
  const suffix = [stored[1], { ...(stored[2] as object), seq: 9 }]
  expect(() => recordLogOf({ schema: recordEventSchema, events: suffix, after: 1 })).toThrow()
})

test('untouched persisted history suffixes equal the full normalized history suffix', () => {
  const stored = rows()
  const all = recordLogOf({ schema: recordEventSchema, events: stored })
  expect(recordLogOf({ schema: recordEventSchema, events: stored.slice(1), after: 1 })).toEqual(
    all.slice(1),
  )
})
