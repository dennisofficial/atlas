import { toCallId, toEventId, toRunId, toThreadId, type Event } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { durableEntries } from '../durable-entries'
import { classify, classifyUncached } from '@dltech/atlas-tool-view'
import { createTranscriptFold } from '../transcript-fold'
import { ECallState, type ToolCall } from '@dltech/atlas-tool-view'

const at = '2026-01-01T00:00:00.000Z'

const envelope = (seq: number) => ({
  id: toEventId(`e${seq}`),
  seq,
  threadId: toThreadId('t'),
  runId: toRunId('r'),
  depth: 0,
  at,
})

const called = (seq: number): Event =>
  ({
    ...envelope(seq),
    type: 'tool-called',
    callId: toCallId('c1'),
    name: 'read',
    input: { path: 'file.ts' },
  }) as Event

const resulted = (args: { seq: number; output: unknown }): Event =>
  ({
    ...envelope(args.seq),
    type: 'tool-result',
    callId: toCallId('c1'),
    name: 'read',
    output: args.output,
  }) as Event

const moved = (args: { seq: number; path: string }): Event =>
  ({ ...envelope(args.seq), type: 'directory-changed', path: args.path }) as Event

const contextLoaded = (args: { seq: number; key: string; content: string }): Event =>
  ({
    ...envelope(args.seq),
    type: 'context-loaded',
    slot: 'skill',
    key: args.key,
    content: args.content,
  }) as Event

const toolCall = (over: Partial<ToolCall>): ToolCall => ({
  callId: toCallId('c1'),
  name: 'read',
  input: {},
  output: {},
  modelText: '',
  cwd: '',
  state: ECallState.Ok,
  note: null,
  at,
  settledAt: at,
  attachments: [],
  ...over,
})

describe('fragment cache tracks everything a fragment reads', () => {
  it('re-reads a held call when the call before it settles and it starts', () => {
    const second = { ...called(2), callId: toCallId('c2') } as Event
    const started = (args: { seq: number; id: string }): Event =>
      ({
        ...envelope(args.seq),
        type: 'tool-dispatched',
        callId: toCallId(args.id),
        name: 'read',
      }) as Event
    const held = [called(1), second, started({ seq: 3, id: 'c1' })]
    const fold = createTranscriptFold()
    fold({ events: held })

    const released = [
      ...held,
      resulted({ seq: 4, output: { path: 'file.ts', lines: 1 } }),
      started({ seq: 5, id: 'c2' }),
    ]
    expect(durableEntries({ events: released })).not.toEqual(durableEntries({ events: held }))
    expect(fold({ events: released })).toEqual(durableEntries({ events: released }))
  })

  it('re-reads a run whose cwd changes when a directory change is prepended', () => {
    const core = [called(1), resulted({ seq: 2, output: { path: '/repo/file.ts', lines: 1 } })]
    const fold = createTranscriptFold()
    fold({ events: core })

    const prefixed = [moved({ seq: -1, path: '/repo' }), ...core]
    expect(fold({ events: prefixed })).toEqual(durableEntries({ events: prefixed }))
  })

  it('re-reads a run when its result is replaced under the same call event', () => {
    const open = called(1)
    const fold = createTranscriptFold()
    fold({ events: [open, resulted({ seq: 2, output: { path: '/repo/file.ts', lines: 1 } })] })

    const replaced = [open, resulted({ seq: 2, output: { path: '/repo/file.ts', lines: 9 } })]
    expect(fold({ events: replaced })).toEqual(durableEntries({ events: replaced }))
  })

  it('keeps an anchor fresh when a later item in the same context run changes', () => {
    const first = contextLoaded({ seq: 1, key: 'x', content: 'one' })
    const second = contextLoaded({ seq: 2, key: 'y', content: 'two' })
    const fold = createTranscriptFold()
    fold({ events: [first, second] })

    const next = [first, { ...second, content: 'changed' } as Event]
    expect(fold({ events: next })).toEqual(durableEntries({ events: next }))
  })
})

describe('classify cache tracks every field of the call', () => {
  it('reclassifies when a call sharing an output object changes its model text', () => {
    const output = {}
    const first = toolCall({ output, modelText: 'a' })
    const second = toolCall({ output, modelText: 'a\nb' })

    expect(classify({ call: first, cwd: '' }).note).toBe('1 l')
    expect(classify({ call: second, cwd: '' }).note).toBe(
      classifyUncached({ call: second, cwd: '' }).note,
    )
    expect(classify({ call: second, cwd: '' }).note).toBe('2 l')
  })
})
