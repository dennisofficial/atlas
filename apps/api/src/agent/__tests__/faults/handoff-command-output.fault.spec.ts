import { expect } from 'bun:test'

import type { CommandOutputFrame } from '@dltech/atlas-protocol'

import { createCommandOutputBus } from '../../bus/command-output-bus'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { callIdOf } from './fault-support'

const CALL_ID = 'c1'
const BEFORE = 'viewer-before-handoff'
const AFTER = 'viewer-after-handoff'
const RENEW_MS = 1_000

type Viewer = { frames: CommandOutputFrame[]; close(): Promise<void> }

const viewers = new Map<string, Viewer>()

const openViewer = async (sessionId: string): Promise<Viewer> => {
  const url = process.env.ATLAS_TEST_REDIS_URL
  if (url === undefined) throw new Error('the fault suite needs Redis')
  const bus = createCommandOutputBus({ url })
  const call = { sessionId, callId: CALL_ID }
  const frames: CommandOutputFrame[] = []
  await bus.subscribe({ call, listener: (frame) => frames.push(frame) })
  const renew = () => void bus.requestWatch({ ...call, watcherId: 'viewer', ttlMs: 15_000 })
  renew()
  const timer = setInterval(renew, RENEW_MS)
  return {
    frames,
    close: async () => {
      clearInterval(timer)
      await bus.close()
    },
  }
}

const shownBy = (viewer: Viewer): string =>
  viewer.frames.reduce<{ source: string; text: string }>(
    (shown, { source, offset, text }) =>
      source === shown.source
        ? { source, text: shown.text.slice(0, offset) + text }
        : { source, text },
    { source: '', text: '' },
  ).text

const viewerOf = (ctx: HandoffContext): Viewer => {
  const viewer = viewers.get(ctx.sessionId)
  if (viewer === undefined) throw new Error('no viewer is open')
  return viewer
}

const closeViewer = async (ctx: HandoffContext): Promise<void> => {
  await viewerOf(ctx).close()
  viewers.delete(ctx.sessionId)
}

const resultsOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID)

describeHandoff({
  name: 'an operator watching the output of a running command',
  prompt: 'run a command that prints before and after the handoff',

  async start(ctx) {
    viewers.set(ctx.sessionId, await openViewer(ctx.sessionId))
    const gate = ctx.gate('gate')
    const command = [
      `echo run >> ${ctx.path('runs')}`,
      `echo ${BEFORE}`,
      `touch ${ctx.path('started')}`,
      `cat ${gate}`,
      `echo ${AFTER}`,
    ].join('; ')
    const host = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              { callId: CALL_ID, name: 'bash', input: { description: 'print twice', command } },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await ctx.waitFor('started', 30_000)
    await waitUntil({
      what: 'the viewer to see the first line',
      check: async () => shownBy(viewerOf(ctx)).includes(BEFORE),
    })
    return host
  },

  async inFlight(ctx) {
    await waitUntil({
      what: 'the next host to send the viewer what the command already printed',
      check: async () => new Set(viewerOf(ctx).frames.map((frame) => frame.source)).size === 2,
    })
    expect(shownBy(viewerOf(ctx)).split(BEFORE)).toHaveLength(2)
    expect(await resultsOf(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the viewer to see the line printed after the handoff',
      check: async () => shownBy(viewerOf(ctx)).includes(AFTER),
    })
    const shown = shownBy(viewerOf(ctx))
    expect(shown.split(BEFORE)).toHaveLength(2)
    expect(shown.split(AFTER)).toHaveLength(2)
    await waitUntil({
      what: 'the command to settle',
      check: async () => (await resultsOf(ctx)).length === 1,
    })
    await closeViewer(ctx)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitUntil({
      what: 'the command to report its interruption',
      check: async () => (await resultsOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
    expect(shownBy(viewerOf(ctx))).not.toContain(AFTER)
    await closeViewer(ctx)
  },
})
