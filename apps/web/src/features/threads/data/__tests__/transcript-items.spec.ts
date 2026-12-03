import { describe, expect, it } from 'bun:test'

import { EStepEnd, toStepId, type StepSignal } from '@dltech/atlas-client/channel'
import { liveSteps, stepsOfSignals } from '@dltech/atlas-client/transcript'
import { EAttachmentStore, toCallId } from '@dltech/atlas-core'
import { EToolState } from '@dltech/atlas-ui/ai/tool'
import type { WireEvent } from '@dltech/atlas-wire/web'

import { eventsFromWire } from '@dltech/atlas-client/transcript'
import {
  durableTranscriptOf,
  EToolFamily,
  ETranscriptKind,
  isTextStreaming,
  transcriptViewOf,
} from '../transcript-items'

const wire = (seq: number, body: Record<string, unknown>): WireEvent => ({
  id: `evt_${seq}`,
  threadId: 'thr_1',
  seq,
  runId: 'run_1',
  depth: 0,
  at: `2026-10-22T10:00:${String(seq).padStart(2, '0')}.000Z`,
  type: String(body.type),
  body: JSON.stringify(body),
})

const said = (seq: number, text: string) => wire(seq, { type: 'user-said', text })
const called = (seq: number, callId: string, input: unknown) =>
  wire(seq, { type: 'tool-called', callId, name: 'bash', input, ordinal: 0 })
const result = (seq: number, callId: string, extra: Record<string, unknown>) =>
  wire(seq, { type: 'tool-result', callId, name: 'bash', ...extra })

const step = toStepId('step_1')
const started: StepSignal = { type: 'step-started', stepId: step }
const chunk = (body: Extract<StepSignal, { type: 'chunk' }>['chunk']): StepSignal => ({
  type: 'chunk',
  stepId: step,
  chunk: body,
})
const viewOf = (args: { events: WireEvent[]; signals?: StepSignal[] }) => {
  const events = eventsFromWire(args.events)
  return transcriptViewOf({
    durable: durableTranscriptOf({ events }),
    live: liveSteps({ steps: stepsOfSignals(args.signals ?? []), events }),
  })
}

describe('a routine prompt', () => {
  it('reads as a visible message from a routine rather than the operator bubble', () => {
    const view = viewOf({
      events: [
        wire(1, {
          type: 'user-said',
          text: 'Summarise what happened overnight',
          via: 'routine',
        }),
      ],
    })

    expect(view.items).toMatchObject([
      {
        kind: ETranscriptKind.Agent,
        text: 'Summarise what happened overnight',
        sender: 'From a routine',
      },
    ])
  })
})

describe('transcriptViewOf', () => {
  it('shows streaming text as a streaming agent item after the user message', () => {
    const view = viewOf({
      events: [said(1, 'hi')],
      signals: [
        started,
        chunk({ type: 'text-start', id: 't1' }),
        chunk({ type: 'text-delta', id: 't1', text: 'Hel' }),
        chunk({ type: 'text-delta', id: 't1', text: 'lo' }),
      ],
    })
    expect(view.items.map((item) => item.kind)).toEqual([
      ETranscriptKind.User,
      ETranscriptKind.Agent,
    ])
    expect(view.items[1]).toMatchObject({ text: 'Hello', streaming: true })
    expect(view.streaming).toBe(true)
    expect(isTextStreaming(view.items)).toBe(true)
  })

  it('maps reasoning chunks to a thought item', () => {
    const view = viewOf({
      events: [said(1, 'hi')],
      signals: [
        started,
        chunk({ type: 'reasoning-start', id: 'r1' }),
        chunk({ type: 'reasoning-delta', id: 'r1', text: 'weighing options' }),
      ],
    })
    expect(view.items[1]).toMatchObject({
      kind: ETranscriptKind.Thought,
      text: 'weighing options',
      streaming: true,
    })
  })

  it('drops a settled thought once later work follows it', () => {
    const view = viewOf({
      events: [said(1, 'hi')],
      signals: [
        started,
        chunk({ type: 'reasoning-start', id: 'r1' }),
        chunk({ type: 'reasoning-delta', id: 'r1', text: 'weighing options' }),
        chunk({ type: 'reasoning-end', id: 'r1' }),
        chunk({ type: 'text-start', id: 't1' }),
        chunk({ type: 'text-delta', id: 't1', text: 'Done' }),
      ],
    })
    expect(view.items.map((item) => item.kind)).toEqual([
      ETranscriptKind.User,
      ETranscriptKind.Agent,
    ])
  })

  it('keeps the trailing thought live while the tools it opened run', () => {
    const view = viewOf({
      events: [said(1, 'hi')],
      signals: [
        started,
        chunk({ type: 'reasoning-start', id: 'r1' }),
        chunk({ type: 'reasoning-delta', id: 'r1', text: 'check the tree' }),
        chunk({ type: 'reasoning-end', id: 'r1' }),
        chunk({
          type: 'tool-call',
          callId: toCallId('call_1'),
          name: 'bash',
          input: { command: 'ls' },
        }),
      ],
    })
    const last = view.items.at(-1)
    expect(last).toMatchObject({ kind: ETranscriptKind.Thought, text: 'check the tree' })
    if (last?.kind !== ETranscriptKind.Thought) throw new Error('expected a thought item')
    expect(last.streaming || last.heldOpen).toBe(true)
  })

  it('shows a call still being dictated as a running tool', () => {
    const callId = toCallId('call_1')
    const view = viewOf({
      events: [said(1, 'hi')],
      signals: [
        started,
        chunk({
          type: 'tool-call',
          callId,
          name: 'bash',
          input: { command: 'ls' },
        }),
      ],
    })
    const tools = view.items[1]
    expect(tools).toMatchObject({ kind: ETranscriptKind.Tools })
    if (tools?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')
    expect(tools.calls[0]).toMatchObject({
      state: EToolState.Running,
      label: 'ls',
    })
  })

  it('shows a dispatched call with no result as running', () => {
    const view = viewOf({
      events: [said(1, 'hi'), called(2, 'call_1', { command: 'ls' })],
    })
    const tools = view.items[1]
    if (tools?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')
    expect(tools.calls[0]?.state).toBe(EToolState.Running)
  })

  it('settles a durable result as done with its output', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        called(2, 'call_1', { command: 'ls' }),
        result(3, 'call_1', { output: {}, modelText: 'a.ts\nb.ts' }),
      ],
    })
    const tools = view.items[1]
    if (tools?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')
    expect(tools.calls[0]).toMatchObject({
      state: EToolState.Done,
      output: 'a.ts\nb.ts',
      elapsed: '1s',
    })
  })

  it('settles an errored result as an error with its message', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        called(2, 'call_1', { command: 'boom' }),
        result(3, 'call_1', { error: { message: 'exit 1' } }),
      ],
    })
    const tools = view.items[1]
    if (tools?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')
    expect(tools.calls[0]).toMatchObject({
      state: EToolState.Error,
      errorText: 'exit 1',
    })
  })

  it('maps a denied call and one awaiting approval', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        called(2, 'call_1', { command: 'rm -rf /' }),
        wire(3, {
          type: 'tool-denied',
          callId: 'call_1',
          name: 'bash',
          reason: 'no',
        }),
        called(4, 'call_2', { command: 'git push' }),
        wire(5, {
          type: 'approval-requested',
          callId: 'call_2',
          reason: 'pushes',
        }),
      ],
    })
    const states = view.items.flatMap((item) =>
      item.kind === ETranscriptKind.Tools ? item.calls.map((call) => call.state) : [],
    )
    expect(states).toEqual([EToolState.Denied, EToolState.AwaitingApproval])
  })

  it('drops the streamed step once its durable event has landed', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        wire(2, {
          type: 'assistant-said',
          parts: [{ type: 'text', text: 'Hello' }],
        }),
      ],
      signals: [
        started,
        chunk({ type: 'text-delta', id: 't1', text: 'Hello' }),
        {
          type: 'step-ended',
          stepId: step,
          end: EStepEnd.Completed,
          supersededBy: null,
        },
      ],
    })
    const agents = view.items.filter((item) => item.kind === ETranscriptKind.Agent)
    expect(agents).toHaveLength(1)
    expect(agents[0]).toMatchObject({ text: 'Hello', streaming: false })
  })

  it('skips legacy boot rows', () => {
    const boot: WireEvent = {
      ...said(1, 'x'),
      type: 'sandbox-boot-step',
      body: '{"step":"a"}',
    }
    expect(viewOf({ events: [boot, said(2, 'hi')] }).items).toHaveLength(1)
  })

  it('stamps durable items with their event time and leaves live ones unstamped', () => {
    const view = viewOf({
      events: [said(1, 'hi'), called(2, 'call_1', { command: 'ls' })],
      signals: [
        started,
        chunk({ type: 'text-start', id: 't1' }),
        chunk({ type: 'text-delta', id: 't1', text: 'ok' }),
      ],
    })
    expect(view.items[0]?.at).toBe('2026-10-22T10:00:01.000Z')
    expect(view.items[1]).toMatchObject({
      kind: ETranscriptKind.Tools,
      at: '2026-10-22T10:00:02.000Z',
    })
    const live = view.items.at(-1)
    expect(live).toMatchObject({
      kind: ETranscriptKind.Agent,
      streaming: true,
    })
    expect(live?.at).toBeUndefined()
  })

  it('stamps an assistant message with its event time', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        wire(2, {
          type: 'assistant-said',
          parts: [{ type: 'text', text: 'done' }],
        }),
      ],
    })
    expect(view.items[1]).toMatchObject({
      kind: ETranscriptKind.Agent,
      at: '2026-10-22T10:00:02.000Z',
    })
  })

  it('marks an agent item fast when its assistant-said event was fast', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        wire(2, {
          type: 'assistant-said',
          parts: [{ type: 'text', text: 'done' }],
          fast: true,
        }),
        wire(3, {
          type: 'assistant-said',
          parts: [{ type: 'text', text: 'standard' }],
        }),
      ],
    })
    expect(view.items[1]).toMatchObject({ kind: ETranscriptKind.Agent, fast: true })
    expect(view.items[2]).toMatchObject({ kind: ETranscriptKind.Agent })
    expect(view.items[2]?.kind === ETranscriptKind.Agent ? view.items[2].fast : 'x').toBeUndefined()
  })
})

describe('tool titles', () => {
  const toolItem = (name: string, input: unknown, output: Record<string, unknown> = {}) => {
    const callId = 'call_1'
    const view = viewOf({
      events: [
        said(1, 'hi'),
        wire(2, { type: 'tool-called', callId, name, input, ordinal: 0 }),
        wire(3, { type: 'tool-result', callId, name, output, modelText: '' }),
      ],
    })
    const item = view.items[1]
    if (item?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')
    return item.calls[0]
  }

  it('phrases a spawn by what it was spawned for', () => {
    expect(toolItem('agent_spawn', { agentType: 'explore', intent: 'vault audit' })).toMatchObject({
      title: 'Spawned vault audit',
      family: EToolFamily.Agent,
    })
  })

  it('phrases a plan update', () => {
    expect(toolItem('task_write', { tasks: [] })).toMatchObject({
      title: 'Updated the plan',
      family: EToolFamily.Plan,
    })
  })

  it('falls back to Called <name> for an unknown tool', () => {
    expect(toolItem('mystery', {})).toMatchObject({
      title: 'Called mystery',
      family: EToolFamily.Other,
    })
  })

  it('gives the memory tool a family of its own', () => {
    expect(toolItem('memory', { action: 'read', name: 'bun-deflate' })).toMatchObject({
      title: 'Recalled bun-deflate',
      family: EToolFamily.Memory,
    })
  })

  it('gives the legacy memory tools the same family', () => {
    for (const name of ['read_memory', 'write_memory', 'edit_memory', 'delete_memory']) {
      expect(toolItem(name, { name: 'bun-deflate' }).family).toBe(EToolFamily.Memory)
    }
  })

  it('names the MCP server a tool belongs to, not the roster key', () => {
    expect(toolItem('mcp__paper__get_guide', {})).toMatchObject({
      title: 'Paper Get guide',
      mcp: { server: 'Paper', key: 'paper', tool: 'Get guide' },
    })
  })

  it('keeps a failed MCP call on the same server and name', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        wire(2, {
          type: 'tool-called',
          callId: 'call_1',
          name: 'mcp__wispr-flow__search_meetings',
          input: {},
          ordinal: 0,
        }),
        wire(3, {
          type: 'tool-result',
          callId: 'call_1',
          name: 'mcp__wispr-flow__search_meetings',
          output: {},
          modelText: '',
          error: { message: 'connect timed out' },
        }),
      ],
    })
    const item = view.items[1]
    if (item?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')

    expect(item.calls[0]).toMatchObject({
      state: EToolState.Error,
      title: 'Wispr Flow Search meetings',
      mcp: { server: 'Wispr Flow', key: 'wispr-flow', tool: 'Search meetings' },
      errorText: 'connect timed out',
    })
  })

  it('leaves tools with a dedicated kind untitled', () => {
    const call = toolItem('bash', { command: 'ls' })
    expect(call?.title).toBeUndefined()
    expect(call?.family).toBeUndefined()
  })

  it('does not title a call that is still running', () => {
    const view = viewOf({
      events: [
        said(1, 'hi'),
        wire(2, {
          type: 'tool-called',
          callId: 'c',
          name: 'mystery',
          input: {},
          ordinal: 0,
        }),
      ],
    })
    const item = view.items[1]
    if (item?.kind !== ETranscriptKind.Tools) throw new Error('expected a tools item')
    expect(item.calls[0]?.title).toBeUndefined()
  })

  it('carries a pasted picture as one attachment on the user item', () => {
    const shot = { path: 'shot.png', mediaType: 'image/png', data: 'aGVsbG8=' }
    const view = viewOf({ events: [wire(1, { type: 'user-said', text: 'look', images: [shot] })] })
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.User,
      attachments: [
        {
          name: 'shot.png',
          mediaType: 'image/png',
          content: { store: EAttachmentStore.Inline, data: 'aGVsbG8=' },
        },
      ],
    })
  })

  it('keeps a message that is only a pasted picture', () => {
    const shot = { path: 'shot.png', mediaType: 'image/png', data: 'aGVsbG8=' }
    const view = viewOf({ events: [wire(1, { type: 'user-said', text: '', images: [shot] })] })
    expect(view.items).toHaveLength(1)
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.User,
      text: '',
      attachments: [{ name: 'shot.png' }],
    })
  })
})

describe('upload-only messages', () => {
  it('keeps a user message that has uploads but no text', () => {
    const uploads = [
      {
        uploadId: '6f1c1d0e-8a58-4a5c-9d49-0d6c1d7f0a01',
        pathname: 'p',
        name: 'a.pdf',
        size: 1,
        mediaType: 'x/y',
      },
    ]
    const view = viewOf({ events: [wire(1, { type: 'user-said', text: '', uploads })] })
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.User,
      attachments: [{ id: uploads[0]?.uploadId, name: 'a.pdf' }],
    })
  })
})

describe('a picture sent with its upload', () => {
  const upload = {
    uploadId: '6f1c1d0e-8a58-4a5c-9d49-0d6c1d7f0a02',
    pathname: 'p/image.png',
    name: 'image.png',
    size: 12,
    mediaType: 'image/png',
  }
  const shot = { path: 'image.png', mediaType: 'image/png', data: 'aGVsbG8=' }

  it('is one attachment carrying both the upload and its inline copy', () => {
    const view = viewOf({
      events: [wire(1, { type: 'user-said', text: '', images: [shot], uploads: [upload] })],
    })
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.User,
      attachments: [
        {
          id: upload.uploadId,
          name: 'image.png',
          content: {
            store: EAttachmentStore.Upload,
            uploadId: upload.uploadId,
            inline: 'aGVsbG8=',
          },
        },
      ],
    })
  })

  it('keeps the other uploads of the same message', () => {
    const other = { ...upload, uploadId: '6f1c1d0e-8a58-4a5c-9d49-0d6c1d7f0a03', name: 'notes.md' }
    const view = viewOf({
      events: [wire(1, { type: 'user-said', text: '', images: [shot], uploads: [upload, other] })],
    })
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.User,
      attachments: [{ name: 'image.png' }, { name: 'notes.md' }],
    })
  })

  it('keeps an upload that has no preview of its own', () => {
    const bigger = { ...upload, uploadId: '6f1c1d0e-8a58-4a5c-9d49-0d6c1d7f0a04', name: 'scan.pdf' }
    const view = viewOf({ events: [wire(1, { type: 'user-said', text: '', uploads: [bigger] })] })
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.User,
      attachments: [{ name: 'scan.pdf', content: { store: EAttachmentStore.Upload } }],
    })
  })
})

describe('the rail prompts', () => {
  it('marks each operator message with the key of its own row', () => {
    const view = viewOf({
      events: [
        said(1, '  first  message '),
        wire(2, { type: 'assistant-said', parts: [{ type: 'text', text: 'ok' }] }),
        said(3, 'second'),
      ],
    })
    const userRows = view.items.filter((item) => item.kind === ETranscriptKind.User)
    expect(view.prompts).toEqual([
      { key: userRows[0]?.id, seq: 0, preview: 'first message', text: 'first  message' },
      { key: userRows[1]?.id, seq: 0, preview: 'second', text: 'second' },
    ])
  })

  it('leaves a routine prompt off the rail', () => {
    const view = viewOf({
      events: [
        wire(1, { type: 'user-said', text: 'Summarise what happened overnight', via: 'routine' }),
      ],
    })
    expect(view.prompts).toEqual([])
  })
})
