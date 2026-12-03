import { describe, expect, it } from 'bun:test'

import type { SummariseReach } from '@dltech/atlas-core'

import { summariseCopyOf } from '../summarise'

const middle: SummariseReach = { throughSeq: 4, messages: 2 }

describe('summariseCopyOf', () => {
  it('counts the earlier messages', () => {
    expect(summariseCopyOf(middle).description).toStartWith(
      'The 2 earlier messages and every reply',
    )
  })
})
