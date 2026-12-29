import { describe, expect, it } from 'bun:test'

import { EPodCallFailure, podCallReplySchema } from '../pod-call'

const replyWith = (reason: string | undefined) => ({
  requestId: 'req-1',
  outcome: { state: 'failed', message: 'it failed', ...(reason === undefined ? {} : { reason }) },
})

describe('podCallReplySchema', () => {
  it.each([undefined, EPodCallFailure.Fenced, EPodCallFailure.TimedOut])(
    'carries a failure whose reason is %p',
    (reason) => {
      expect(podCallReplySchema.parse(replyWith(reason))).toEqual(replyWith(reason) as never)
    },
  )

  it('names the reasons with the values the hosts exchange', () => {
    expect(podCallReplySchema.safeParse(replyWith('fenced')).success).toBe(true)
    expect(podCallReplySchema.safeParse(replyWith('timed-out')).success).toBe(true)
    expect(podCallReplySchema.safeParse(replyWith('timeout')).success).toBe(false)
  })
})
