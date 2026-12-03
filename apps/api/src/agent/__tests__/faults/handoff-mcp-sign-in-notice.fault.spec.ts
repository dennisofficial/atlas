import { INBOX_KIND_EVENT, inboxEventPayloadOf } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess, ReadEvent } from '../../testing/fault-rig'
import { callIdOf } from './fault-support'

const HOLD_CALL_ID = 'hold'

const rowsOf = async (args: { ctx: HandoffContext; type: string }): Promise<readonly ReadEvent[]> =>
  (await args.ctx.record()).filter((row) => row.type === args.type)

const dispatchesOf = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> =>
  (await rowsOf({ ctx, type: 'tool-called' })).filter((row) => callIdOf(row) === HOLD_CALL_ID)

describeHandoff({
  name: 'a sign-in notice that lands while no host holds the session',
  prompt: 'ask the operator to sign in and stop',

  async start(ctx): Promise<HostProcess> {
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: {
        [ctx.sessionId]: [{ text: 'waiting for the operator to approve the sign-in' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the first turn to end',
      check: async () => (await rowsOf({ ctx, type: 'turn-ended' })).length === 1,
    })
    return hostA
  },

  takeOverScripts({ sessionId, ctx }) {
    const gates = ctx.gate('hold')
    return {
      [sessionId]: [
        {
          calls: [
            {
              callId: HOLD_CALL_ID,
              name: 'bash',
              input: { description: 'hold the woken turn', command: `cat ${gates}` },
            },
          ],
        },
        { text: 'used the signed-in tools' },
      ],
    }
  },

  async beforeClaim(ctx) {
    await ctx.rig.plane.post({
      sessionId: ctx.sessionId,
      kind: INBOX_KIND_EVENT,
      payload: inboxEventPayloadOf({
        event: { type: 'mcp-sign-in-granted', server: 'docs' },
        clientId: 'mcp-sign-in-granted:state-1',
      }),
    })
  },

  async inFlight(ctx) {
    await waitUntil({
      what: 'the woken turn to reach its held call',
      check: async () => (await dispatchesOf(ctx)).length === 1,
    })
    expect(await rowsOf({ ctx, type: 'turn-started' })).toHaveLength(2)
    expect(await rowsOf({ ctx, type: 'mcp-sign-in-granted' })).toHaveLength(1)
    expect(await dispatchesOf(ctx)).toHaveLength(1)
  },

  async release(ctx) {
    await ctx.release('hold')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the woken turn to end',
      check: async () => (await rowsOf({ ctx, type: 'turn-ended' })).length === 2,
    })
    expect(await rowsOf({ ctx, type: 'turn-started' })).toHaveLength(2)
    expect(await rowsOf({ ctx, type: 'mcp-sign-in-granted' })).toHaveLength(1)
  },

  async runs(ctx) {
    return (await dispatchesOf(ctx)).length
  },
})
