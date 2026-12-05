import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { expect } from 'bun:test'

import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import { callIdOf } from './fault-support'
import { releaseWake, WAKE_GATE } from './sandbox-wake-support'

const CALL_ID = 'c1'
const VALUE = 'the-login-code'

const knobs = { wakeGateFile: WAKE_GATE, plugins: true }

const ofCall = async (ctx: HandoffContext, type: string) =>
  (await ctx.record()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

const answerFileOf = (ctx: HandoffContext): string =>
  join(ctx.rig.sandboxHomeOf(ctx.sessionId), 'requests', CALL_ID)

const answerPostsOf = async (ctx: HandoffContext) =>
  (await ctx.record()).filter(
    (row) =>
      row.type === 'input-posted' && (row.event as { kind?: string }).kind === 'operator-answer',
  )

const consumedOf = async (ctx: HandoffContext) => {
  const posted = new Set(
    (await answerPostsOf(ctx)).map((row) => (row.event as { inboxId: number }).inboxId),
  )
  return (await ctx.record()).filter(
    (row) =>
      row.type === 'input-consumed' && posted.has((row.event as { inboxId: number }).inboxId),
  )
}

const turnEndsOf = async (ctx: HandoffContext) =>
  (await ctx.record()).filter((row) => row.type === 'turn-ended')

const saidOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'assistant-said')

describeHandoff({
  name: 'an operator answer posted while the pod is not ready',
  prompt: 'log in',
  prepared: true,
  knobs,
  podRestart: 'survives',

  async start(ctx): Promise<HostProcess> {
    releaseWake({ ctx })
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              { callId: CALL_ID, name: 'operator_input', input: { prompt: 'the login code' } },
            ],
          },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the operator_input call to park',
      check: async () => (await ofCall(ctx, 'tool-parked')).length === 1,
    })
    await waitUntil({
      what: 'the parked turn to end',
      check: async () => (await turnEndsOf(ctx)).length === 1,
    })
    rmSync(ctx.path(WAKE_GATE), { force: true })
    return hostA
  },

  async wake(ctx) {
    expect(await ofCall(ctx, 'tool-result')).toHaveLength(0)
    await ctx.rig.plane.post({
      sessionId: ctx.sessionId,
      kind: 'operator-answer',
      payload: JSON.stringify({ callId: CALL_ID, sealedValue: VALUE }),
    })
  },

  async inFlight(ctx) {
    await waitUntil({
      what: 'host B to record the answer while its pod is not ready',
      check: async () => (await answerPostsOf(ctx)).length === 1,
    })
    const posts = await answerPostsOf(ctx)
    expect(posts).toHaveLength(1)
    expect(posts[0]?.event).toMatchObject({ callId: CALL_ID })
    expect(JSON.stringify(posts[0]?.event)).not.toContain(VALUE)
    expect(await ofCall(ctx, 'tool-result')).toHaveLength(0)
    expect(existsSync(answerFileOf(ctx))).toBe(false)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the answer to be delivered and the turn to resume',
      check: async () => (await saidOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
    expect(await ofCall(ctx, 'tool-result')).toHaveLength(1)
    expect(await answerPostsOf(ctx)).toHaveLength(1)
    expect(await consumedOf(ctx)).toHaveLength(1)
    expect(readFileSync(answerFileOf(ctx), 'utf8')).toBe(VALUE)
  },

  async runs(ctx) {
    return (await ofCall(ctx, 'tool-result')).length
  },
})
