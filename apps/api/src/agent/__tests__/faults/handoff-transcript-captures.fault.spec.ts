import { rmSync } from 'node:fs'

import { expect } from 'bun:test'

import type { HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import {
  CALL_ID,
  GATE,
  KNOBS,
  assistantTextOf,
  chartSourceOf,
  expectEverything,
  expectPostedOnce,
  expectSendCaptures,
  expectSenderCaptures,
  expectSourcesReplaced,
  notesSourceOf,
  openGate,
  peerIdOf,
  prepareSources,
  registerDaemonUrl,
  removeSources,
  replaceSource,
  sendResultCountOf,
  sendTextOf,
} from './transcript-captures-support'

const senderResultsOf = (ctx: HandoffContext) => sendResultCountOf(ctx)

describeHandoff({
  name: 'a transcript image and report link survive without an explicit files argument',
  prompt: 'send the report to the peer',
  podRestart: 'survives',
  knobs: KNOBS,

  takeOverScripts({ sessionId, ctx }) {
    return {
      [sessionId]: [{ text: 'host b finished' }],
      [peerIdOf(ctx)]: [{ text: 'got the report' }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    rmSync(GATE, { force: true })
    prepareSources(ctx)

    const peerId = peerIdOf(ctx)
    await ctx.rig.newSession({ sessionId: peerId })
    const peerDaemon = await ctx.rig.spawnDaemonFor({ sessionId: peerId })
    registerDaemonUrl({ sessionId: peerId, url: peerDaemon.url })

    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            text: assistantTextOf(ctx),
            calls: [
              {
                callId: CALL_ID,
                name: 'send_message',
                input: { to: peerId, text: sendTextOf(ctx) },
              },
            ],
          },
          { text: 'host a finished' },
        ],
        [peerId]: [{ text: 'got the report' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })

    await expectSenderCaptures(ctx)
    replaceSource(chartSourceOf(ctx))
    replaceSource(notesSourceOf(ctx))

    await expectSendCaptures(ctx)
    removeSources(ctx)
    return hostA
  },

  async inFlight(ctx) {
    expect(await senderResultsOf(ctx)).toBe(0)
    await expectPostedOnce(ctx)
    expectSourcesReplaced(ctx)
  },

  release: async () => {
    openGate()
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the sender to record the send result',
      check: async () => (await senderResultsOf(ctx)) === 1,
      timeoutMs: 60_000,
    })
    await expectEverything(ctx)
  },

  async runs(ctx) {
    return await senderResultsOf(ctx)
  },
})
