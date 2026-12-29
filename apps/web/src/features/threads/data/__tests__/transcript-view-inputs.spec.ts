import { describe, expect, it } from 'bun:test'

import { toStepId, type StepSignal } from '@dltech/atlas-client/channel'
import {
  EAuthor,
  EEntryKind,
  eventsFromWire,
  EThinkingVisibility,
  liveSteps,
  stepsOfSignals,
  type TranscriptEntryFold,
} from '@dltech/atlas-client/transcript'
import { EAgentStatus, toCallId } from '@dltech/atlas-core'
import type { WireEvent } from '@dltech/atlas-wire/web'

import { durableTranscriptOf, ETranscriptKind, transcriptViewOf } from '../transcript-items'

const wire = (seq: number, body: Record<string, unknown>): WireEvent => ({
  id: `evt_${seq}`,
  threadId: 'thr_1',
  seq,
  runId: 'run_1',
  depth: 0,
  at: `2026-12-29T10:00:${String(seq).padStart(2, '0')}.000Z`,
  type: String(body.type),
  body: JSON.stringify(body),
})

const said = wire(1, { type: 'user-said', text: 'go' })
const stepId = toStepId('step_1')
const chunk = (body: Extract<StepSignal, { type: 'chunk' }>['chunk']): StepSignal => ({
  type: 'chunk',
  stepId,
  chunk: body,
})
const spawned = wire(2, {
  type: 'agent-spawned',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  mode: 'fresh',
})

describe('what the live step reads from the durable part', () => {
  it('shortens a live path against the worktree the session last entered', () => {
    const events = eventsFromWire([
      said,
      wire(2, { type: 'worktree-entered', path: '/work/tree', branch: 'fix' }),
    ])
    const signals: StepSignal[] = [
      { type: 'step-started', stepId },
      chunk({
        type: 'tool-call',
        callId: toCallId('call_1'),
        name: 'read',
        input: { path: '/work/tree/src/a.ts' },
      }),
    ]
    const { items } = transcriptViewOf({
      durable: durableTranscriptOf({ events }),
      live: liveSteps({ steps: stepsOfSignals(signals), events }),
    })
    const tools = items.find((item) => item.kind === ETranscriptKind.Tools)
    expect(tools?.kind === ETranscriptKind.Tools ? tools.calls[0]?.label : undefined).toBe(
      'src/a.ts',
    )
  })

  it('cuts the streaming reply at the reveal gate', () => {
    const live = stepsOfSignals([
      { type: 'step-started', stepId },
      chunk({ type: 'text-start', id: 't1' }),
      chunk({ type: 'text-delta', id: 't1', text: 'Hello there' }),
    ])
    const durable = durableTranscriptOf({ events: eventsFromWire([said]) })
    const [, whole] = transcriptViewOf({ durable, live }).items
    if (whole?.kind !== ETranscriptKind.Agent) throw new Error('expected a reply')
    expect(whole.text).toBe('Hello there')
    const [, cut] = transcriptViewOf({
      durable,
      live,
      reveal: { key: whole.id, revealed: 5 },
    }).items
    expect(cut).toMatchObject({ text: 'Hello' })
  })
})

describe('what a surface passes beside the durable part', () => {
  it('hands the live output of a running browser call to its card', () => {
    const durable = durableTranscriptOf({
      events: eventsFromWire([
        said,
        wire(2, {
          type: 'tool-called',
          callId: 'call_1',
          name: 'browser',
          input: { action: 'click', tabId: 'tab_1' },
          ordinal: 0,
        }),
      ]),
    })
    const output = JSON.stringify({ tabId: 'tab_1', host: 'dashboard.stripe.com' })
    const outputs = new Map([[toCallId('call_1'), output]])
    expect(transcriptViewOf({ durable, live: [] }).items[1]).toMatchObject({
      group: { running: false },
    })
    expect(transcriptViewOf({ durable, live: [], outputs }).items[1]).toMatchObject({
      group: { title: 'dashboard.stripe.com', running: true },
    })
  })

  it('keeps a settled thought only when the surface keeps thinking', () => {
    const durable = durableTranscriptOf({
      events: eventsFromWire([
        said,
        wire(2, {
          type: 'assistant-said',
          parts: [
            { type: 'reasoning', text: 'hm' },
            { type: 'text', text: 'ok' },
          ],
        }),
      ]),
    })
    const kindsOf = (thinking?: EThinkingVisibility) =>
      transcriptViewOf({
        durable,
        live: [],
        ...(thinking === undefined ? {} : { thinking }),
      }).items.map((item) => item.kind)
    const withoutThought = [ETranscriptKind.User, ETranscriptKind.Agent]
    expect(kindsOf()).toEqual(withoutThought)
    expect(kindsOf(EThinkingVisibility.Stream)).toEqual(withoutThought)
    expect(kindsOf(EThinkingVisibility.Keep)).toEqual([
      ETranscriptKind.User,
      ETranscriptKind.Thought,
      ETranscriptKind.Agent,
    ])
  })

  it('keeps the time a row already has over the stamp of its event', () => {
    const durable = durableTranscriptOf({ events: eventsFromWire([said, spawned]) })
    const [spawn] = durable.spawns
    if (spawn === undefined) throw new Error('expected a spawn')
    const call = wire(3, {
      type: 'tool-called',
      callId: 'call_1',
      name: 'agent_spawn',
      input: { agentType: 'explore', intent: 'vault audit', brief: 'Audit' },
      ordinal: 0,
    })
    const { items } = transcriptViewOf({
      durable: {
        ...durableTranscriptOf({ events: eventsFromWire([said, spawned, call]) }),
        stamps: new Map([[spawn.id, '2026-12-29T23:00:00.000Z']]),
      },
      live: [],
    })
    expect(items.find((item) => item.kind === ETranscriptKind.Spawn)?.at).toBe(spawned.at)
  })
})

describe('what the durable part reads beside its events', () => {
  it('draws the rows of the plugin entries', () => {
    const pluginRow: TranscriptEntryFold = (events) =>
      new Map(
        events
          .filter((event) => event.type === 'tool-parked')
          .map((event) => [
            event.id,
            {
              kind: EEntryKind.Rotated,
              author: EAuthor.Model,
              key: event.id,
              text: 'a plugin row',
              handoff: 'handed over',
            },
          ]),
      )
    const events = eventsFromWire([
      said,
      wire(2, {
        type: 'tool-parked',
        callId: 'call_1',
        name: 'operator_input',
        request: { kind: 'input', prompt: 'paste the token' },
      }),
    ])
    const textsOf = (pluginEntries?: readonly TranscriptEntryFold[]) =>
      durableTranscriptOf({ events, pluginEntries }).entries.map((entry) => entry.text)
    expect(textsOf()).not.toContain('a plugin row')
    expect(textsOf([pluginRow])).toContain('a plugin row')
  })

  it('settles a spawn from an ending that only the lifecycle holds', () => {
    const ended = wire(5, {
      type: 'agent-ended',
      agentId: 'thr_child',
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Finished,
      prose: 'Found 3 issues',
      turns: 2,
      toolCalls: 5,
    })
    const statusOf = (lifecycle?: WireEvent[]) =>
      durableTranscriptOf({
        events: eventsFromWire([said, spawned]),
        lifecycle: lifecycle === undefined ? undefined : eventsFromWire(lifecycle),
      }).spawns.map((spawn) => spawn.status)
    expect(statusOf()).toEqual([EAgentStatus.Running])
    expect(statusOf([ended])).toEqual([EAgentStatus.Finished])
  })
})
