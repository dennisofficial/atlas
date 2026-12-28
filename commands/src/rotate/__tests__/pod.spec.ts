import { describe, expect, it } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  ECompactionAnchor,
  EFinishReason,
  EModelPurpose,
  type Event,
  type EventDraft,
  type ModelPort,
  type RecordBody,
} from '@dltech/atlas-core'

import {
  REFUSAL_ROTATE_FAILED,
  REFUSAL_ROTATE_NO_MODEL,
  REFUSAL_ROTATE_NOTHING,
  REFUSAL_ROTATE_UNCHANGED,
  rotateHandler,
  rotateNow,
} from '../pod'
import { eventsFrom, replied, said } from '../../rewind/__tests__/fixture'

const rotated = (handoff: string): EventDraft => ({ type: 'rotated', handoff })

const conversation = () => eventsFrom([said('first'), replied('one')])

const run = async ({
  args = {},
  model,
  visibleEvents = conversation,
  runningChildren = 0,
  runningAgents = [],
}: {
  args?: unknown
  model?: ModelPort | undefined
  visibleEvents?: () => readonly Event[]
  runningChildren?: number
  runningAgents?: readonly { agentId: string; agentType?: string; intent?: string }[]
}) => {
  const appended: (EventDraft | RecordBody)[] = []
  const logged: string[] = []
  const result = await rotateHandler({
    args,
    sessionId: 's1',
    inboxId: 7,
    model,
    visibleEvents,
    logEvents: () => [],
    visibility: () => ({ spans: [] }),
    append: async (drafts) => {
      appended.push(...drafts)
    },
    runningChildren: () => runningChildren,
    runningAgents: () => runningAgents,
    log: (message) => {
      logged.push(message)
    },
  })
  return { appended, logged, result }
}

const textOf = (model: ScriptedModel): string =>
  JSON.stringify(model.requests[0]?.assembled.messages[0]?.message ?? '')

const handoffOf = (appended: readonly (EventDraft | RecordBody)[]): string => {
  const first = appended[0]
  if (first === undefined || first.type !== 'rotated') throw new Error('no rotated event')
  return first.handoff
}

describe('rotateHandler', () => {
  it('appends exactly one rotated event with the trimmed brief, closed by the command inbox', async () => {
    const model = new ScriptedModel([{ text: '  the brief  ' }])
    const { appended, result } = await run({ model })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', inboxId: 7 }])
    expect(model.requests).toHaveLength(1)
    expect(model.requests[0]?.tools).toEqual([])
    expect(model.requests[0]?.call?.purpose).toBe(EModelPurpose.RotationBrief)
    expect(model.requests[0]?.call?.threadId).toBeDefined()
  })

  it('sends the transcript since the previous boundary', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([
          said('first'),
          replied('one'),
          rotated('the old brief'),
          said('second'),
          replied('two'),
        ]),
    })
    expect(result).toEqual({ kind: 'done' })
    const sent = textOf(model)
    expect(sent).toContain('second')
    expect(sent).toContain('two')
    expect(sent).not.toContain('first')
    expect(sent).toContain('Handoff brief from the previous rotation: the old brief')
  })

  it('puts the operator instruction in the request and on the event', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { appended, result } = await run({
      model,
      args: { instructions: 'ship the migration first' },
    })
    expect(result).toEqual({ kind: 'done' })
    expect(textOf(model)).toContain('Rotation instructions: ship the migration first')
    expect(model.requests[0]?.assembled.system[0]?.text).toContain(
      'latest unanswered operator question',
    )
    expect(appended).toEqual([
      {
        type: 'rotated',
        handoff: 'the brief',
        instructions: 'ship the migration first',
        inboxId: 7,
      },
    ])
  })

  it('carries the percent when rotateNow runs automatically', async () => {
    const appended: (EventDraft | RecordBody)[] = []
    const result = await rotateNow({
      model: new ScriptedModel([{ text: 'the brief' }]),
      visibleEvents: conversation,
      append: async (drafts) => {
        appended.push(...drafts)
      },
      auto: { percent: 86 },
    })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', auto: { percent: 86 } }])
  })

  it('refuses a second run with nothing since the last rotation', async () => {
    const model = new ScriptedModel([{ text: 'x' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () => eventsFrom([said('first'), replied('one'), rotated('the brief')]),
    })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_ROTATE_UNCHANGED })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('refuses a replay where only a compaction marker landed after the boundary', async () => {
    const model = new ScriptedModel([{ text: 'x' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([
          said('first'),
          replied('one'),
          rotated('the brief'),
          {
            type: 'history-compacted',
            anchor: ECompactionAnchor.Prefix,
            fromSeq: 1,
            throughSeq: 2,
            summary: 'the old turns',
            replaced: 2,
          },
        ]),
    })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_ROTATE_UNCHANGED })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('rotates again once the thread has work after the boundary', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([said('first'), replied('one'), rotated('old brief'), said('second')]),
    })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toHaveLength(1)
  })

  it('carries the current context blocks right after the rotation, so the new window holds them', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const loaded = (content: string): EventDraft => ({
      type: 'context-loaded',
      slot: 'memory-index',
      key: 'index',
      content,
    })
    const { appended, result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([
          said('first'),
          loaded('old index'),
          replied('one'),
          loaded('new index'),
          { type: 'context-loaded', slot: 'access', key: 'current', content: '' },
        ]),
    })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([
      { type: 'rotated', handoff: 'the brief', inboxId: 7 },
      { type: 'context-loaded', slot: 'memory-index', key: 'index', content: 'new index' },
    ])
  })

  it('refuses a second rotation when only the carried context blocks follow the first', async () => {
    const model = new ScriptedModel([{ text: 'x' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([
          said('first'),
          replied('one'),
          rotated('the brief'),
          { type: 'context-loaded', slot: 'memory-index', key: 'index', content: 'the index' },
        ]),
    })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_ROTATE_UNCHANGED })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('rotates a thread whose only content is the summary that covered the request', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([
          {
            type: 'history-compacted',
            anchor: ECompactionAnchor.Prefix,
            fromSeq: 1,
            throughSeq: 2,
            summary: 'the summary that covered the request',
            replaced: 2,
          },
          replied('the long run'),
        ]),
    })
    expect(result).toEqual({ kind: 'done' })
    expect(textOf(model)).toContain('the long run')
    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', inboxId: 7 }])
  })

  it('writes the fallback brief without a visible operator message', async () => {
    const model = new ScriptedModel([{ text: '' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () =>
        eventsFrom([
          {
            type: 'history-compacted',
            anchor: ECompactionAnchor.Prefix,
            fromSeq: 1,
            throughSeq: 2,
            summary: 'the summary that covered the request',
            replaced: 2,
          },
          replied('the long run'),
        ]),
    })
    expect(result).toEqual({ kind: 'done' })
    const handoff = handoffOf(appended)
    expect(handoff).toContain('End of the transcript')
    expect(handoff).toContain('the long run')
    expect(handoff).not.toContain('Messages since the last rotation')
  })

  it('refuses a thread without a message', async () => {
    const model = new ScriptedModel([{ text: 'x' }])
    const { appended, result } = await run({
      model,
      visibleEvents: () => eventsFrom([replied('one')]),
    })
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_ROTATE_NOTHING })
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(0)
  })

  it('refuses without a model', async () => {
    const { appended, result } = await run({})
    expect(result).toEqual({ kind: 'refused', reason: REFUSAL_ROTATE_NO_MODEL })
    expect(appended).toEqual([])
  })

  it('waits for the running sub-agents instead of refusing', async () => {
    const model = new ScriptedModel([{ text: 'x' }])
    const { appended, logged, result } = await run({
      model,
      runningChildren: 1,
      runningAgents: [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }],
    })
    expect(result).toEqual({ kind: 'done' })
    expect(appended).toEqual([
      {
        type: 'rotation-pending',
        agents: [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }],
        inboxId: 7,
      },
    ])
    expect(logged).toEqual(['the rotation waits for the running sub-agents'])
    expect(model.requests).toHaveLength(0)
  })

  it('keeps the instructions on the pending rotation', async () => {
    const { appended } = await run({
      args: { instructions: 'ship the migration first' },
      runningChildren: 2,
      runningAgents: [
        { agentId: 'agent-1', agentType: 'explore' },
        { agentId: 'agent-2', agentType: 'builder' },
      ],
    })

    expect(appended).toEqual([
      {
        type: 'rotation-pending',
        agents: [
          { agentId: 'agent-1', agentType: 'explore' },
          { agentId: 'agent-2', agentType: 'builder' },
        ],
        instructions: 'ship the migration first',
        inboxId: 7,
      },
    ])
  })

  it('rotates with a brief written without a model when the model returns an empty one', async () => {
    const { appended, result } = await run({ model: new ScriptedModel([{ text: ' ' }]) })
    expect(result).toEqual({ kind: 'done' })
    const handoff = handoffOf(appended)
    expect(handoff).toContain('the model returned an empty handoff brief')
    expect(handoff).toContain('first')
    expect(handoff).toContain('one')
  })

  it('rotates with a brief written without a model when the content filter blocks the brief', async () => {
    const model = new ScriptedModel([
      { text: 'I cannot help with', finishReason: EFinishReason.ContentFilter },
    ])
    const { appended, result } = await run({
      model,
      args: { instructions: 'ship the migration first' },
      visibleEvents: () =>
        eventsFrom([
          said('first'),
          replied('one'),
          rotated('old brief'),
          said('second'),
          replied('two'),
        ]),
    })
    expect(result).toEqual({ kind: 'done' })
    const handoff = handoffOf(appended)
    expect(handoff).toContain("the model's content filter blocked the handoff brief")
    expect(handoff).toContain('## Rotation instructions\n\nship the migration first')
    expect(handoff).toContain('second')
    expect(handoff).toContain('two')
    expect(handoff).not.toContain('I cannot help with')
    expect(handoff).toContain('Handoff brief from the previous rotation: old brief')
    expect(appended[0]).toMatchObject({ instructions: 'ship the migration first', inboxId: 7 })
  })

  it('refuses when the model throws', async () => {
    const { appended, result } = await run({
      model: new ScriptedModel([{ throws: new Error('boom') }]),
    })
    expect(result).toEqual({ kind: 'refused', reason: `${REFUSAL_ROTATE_FAILED}: boom` })
    expect(appended).toEqual([])
  })

  it('refuses unparsable args', async () => {
    const { result } = await run({ args: { instructions: 7 } })
    expect(result.kind).toBe('refused')
  })
})
