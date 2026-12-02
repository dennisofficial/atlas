import { describe, expect, test } from 'bun:test'

import {
  checkpointForRewind,
  checkpointRefOf,
  checkpointRefPrefixOf,
  prunedRefsOf,
  refPrefixOf,
  rewindBackupRefOf,
} from '../checkpoints'

const THREAD = 'thread-1'

const refAt = (seq: number): string => checkpointRefOf({ threadId: THREAD, seq })

describe('checkpoint refs', () => {
  test('a checkpoint ref sits under the hidden atlas namespace of its thread', () => {
    expect(refAt(12)).toBe('refs/atlas/checkpoints/thread-1/12')
    expect(refPrefixOf(refAt(12))).toBe(checkpointRefPrefixOf(THREAD))
  })

  test('a rewind backup ref is keyed by the rewind request', () => {
    expect(rewindBackupRefOf({ threadId: THREAD, inboxId: 7 })).toBe(
      'refs/atlas/rewind-backups/thread-1/7',
    )
  })
})

describe('checkpointForRewind', () => {
  test('picks the checkpoint of the turn that holds the message', () => {
    const refs = [refAt(3), refAt(10), refAt(25)]
    expect(checkpointForRewind({ refs, threadId: THREAD, messageSeq: 11 })).toBe(refAt(10))
    expect(checkpointForRewind({ refs, threadId: THREAD, messageSeq: 30 })).toBe(refAt(25))
  })

  test('answers nothing when no checkpoint precedes the message', () => {
    expect(
      checkpointForRewind({ refs: [refAt(10)], threadId: THREAD, messageSeq: 10 }),
    ).toBeUndefined()
  })

  test('ignores refs of other threads and refs that are not numbered', () => {
    const refs = [
      checkpointRefOf({ threadId: 'thread-2', seq: 9 }),
      `${checkpointRefPrefixOf(THREAD)}latest`,
      refAt(4),
    ]
    expect(checkpointForRewind({ refs, threadId: THREAD, messageSeq: 10 })).toBe(refAt(4))
  })
})

describe('prunedRefsOf', () => {
  test('keeps the newest refs by number and prunes the rest', () => {
    const refs = [refAt(2), refAt(10), refAt(9), refAt(100)]
    expect(prunedRefsOf({ refs, prefix: checkpointRefPrefixOf(THREAD), keep: 2 })).toEqual([
      refAt(9),
      refAt(2),
    ])
  })

  test('prunes nothing while the thread holds fewer refs than it keeps', () => {
    expect(
      prunedRefsOf({ refs: [refAt(1)], prefix: checkpointRefPrefixOf(THREAD), keep: 5 }),
    ).toEqual([])
  })
})
