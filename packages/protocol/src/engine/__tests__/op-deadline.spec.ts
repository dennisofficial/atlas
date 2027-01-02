import { describe, expect, it } from 'bun:test'

import { ECallFailure, ECallStatus, type CallOp } from '../../ops'
import { defineOp, type CallContext } from '../group'
import { deadlineMessage, invokeOp } from '../results'

const OP: CallOp = { op: 'grep', pattern: 'x', path: '/tmp' }

const contextWith = (signal: AbortSignal): CallContext => ({
  key: 'k',
  signal,
  output: () => {},
  publish: () => {},
})

describe('invokeOp deadline', () => {
  it('fails a call that outlives its deadline and aborts the handler', async () => {
    let seen: AbortSignal | undefined
    const handler = defineOp({
      op: 'grep',
      deadlineMs: 30,
      run: async ({ ctx }) => {
        seen = ctx.signal
        return await new Promise(() => {})
      },
    })

    const result = await invokeOp({
      handler,
      op: OP,
      ctx: contextWith(new AbortController().signal),
    })

    expect(result).toEqual({
      status: ECallStatus.Failed,
      op: 'grep',
      error: {
        code: ECallFailure.Internal,
        message: deadlineMessage({ op: 'grep', deadlineMs: 30 }),
      },
    })
    expect(seen?.aborted).toBe(true)
  })

  it('does not tell a browser action to narrow a search, and says its effect is unknown', () => {
    const message = deadlineMessage({ op: 'browser.act', deadlineMs: 65_000 })

    expect(message).toBe(
      'browser.act did not finish within 65 s, so the pod stopped it. It is unknown whether the action happened, so check the page before you repeat it.',
    )
  })

  it('returns the value of a call that finishes in time', async () => {
    const handler = defineOp({ op: 'grep', deadlineMs: 1000, run: async () => [] })

    const result = await invokeOp({
      handler,
      op: OP,
      ctx: contextWith(new AbortController().signal),
    })

    expect(result).toEqual({ status: ECallStatus.Ok, op: 'grep', value: [] })
  })

  it('still passes the caller cancellation to the handler', async () => {
    const cancel = new AbortController()
    let seen: AbortSignal | undefined
    const handler = defineOp({
      op: 'grep',
      deadlineMs: 1000,
      run: async ({ ctx }) => {
        seen = ctx.signal
        cancel.abort()
        return []
      },
    })

    await invokeOp({ handler, op: OP, ctx: contextWith(cancel.signal) })

    expect(seen?.aborted).toBe(true)
  })
})
