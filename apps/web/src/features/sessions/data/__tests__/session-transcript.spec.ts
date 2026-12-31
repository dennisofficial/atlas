import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  EMPTY_PENDING,
  EAgentStart,
  EAgentStatus,
  ECompactionAnchor,
  EResumePoint,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  ESessionStatus,
  foldableEvents,
  toCallId,
  toRunId,
  toThreadId,
  visibleEvents,
  type RecordEventBody,
  type RecordEvent,
} from '@dltech/atlas-core'
import { ESessionConnection, type SessionSnapshot } from '@dltech/atlas-client/stream'
import {
  overlayStepOf,
  runKey,
  spawnGroupSummaryOf,
  tailRunOfSteps,
} from '@dltech/atlas-client/transcript'
import { EBlockKind } from '@dltech/atlas-core'
import { EStreamBlockKind } from '@dltech/atlas-protocol'

import { ETranscriptKind } from '@/features/threads/data/transcript-kind'

import { sessionTranscriptOf } from '../session-transcript'

describe('a message from another session', () => {
  const peerSaid = (session: string): RecordEventBody[] => [
    { type: 'user-said', text: 'second reply ok', sender: { session }, via: 'peer-agent' as never },
  ]

  it('names the session that sent it, above a message rather than inside a notice', () => {
    const view = sessionTranscriptOf({
      events: mint(peerSaid('ses_2')),
      foldable: mint(peerSaid('ses_2')),
      pending: EMPTY_PENDING,
      overlay: undefined,
      sessionNameOf: (id) => (id === 'ses_2' ? 'Fix login' : undefined),
    })
    expect(view.items[0]).toMatchObject({
      kind: ETranscriptKind.Agent,
      text: 'second reply ok',
      sender: 'From Fix login',
    })
  })

  it('never falls back to a raw id when the session is unknown', () => {
    const view = sessionTranscriptOf({
      events: mint(peerSaid('ses_2')),
      foldable: mint(peerSaid('ses_2')),
      pending: EMPTY_PENDING,
      overlay: undefined,
      sessionNameOf: () => undefined,
    })
    const row = view.items[0]
    expect(row?.kind === ETranscriptKind.Agent ? row.sender : '').toBe('From another session')
  })
})

describe('a rewind that landed inside an earlier turn', () => {
  it('keeps the stopped row resumable', () => {
    const events = visibleEvents(
      mint([
        { type: 'user-said', text: 'read the repo' },
        { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
        { type: 'user-said', text: 'list the files in the repo root, then stop' },
        {
          type: 'turn-ended',
          turnId: 'turn-1',
          outcome: ETurnOutcome.Completed,
          by: ETurnEndedBy.Agent,
        },
        { type: 'history-rewound', toSeq: 3 },
        { type: 'turn-started', turnId: 'turn-2', cause: ETurnCause.Input },
        {
          type: 'assistant-said',
          parts: [{ type: 'text', text: 'I listed the repo root.' }],
          interrupted: true,
          stopped: true,
        },
        {
          type: 'turn-ended',
          turnId: 'turn-2',
          outcome: ETurnOutcome.Stopped,
          by: ETurnEndedBy.Operator,
        },
      ]),
    )
    const stopped = sessionTranscriptOf({
      events,
      foldable: events,
      pending: EMPTY_PENDING,
      overlay: undefined,
    }).items.filter((item) => item.kind === ETranscriptKind.Agent && item.stopped === true)

    expect(
      stopped.map((item) => (item.kind === ETranscriptKind.Agent ? item.resume : null)),
    ).toEqual([{ kind: EResumePoint.Clean, discard: { fromSeq: 7, throughSeq: 7 } }])
  })
})

const call = toCallId('call-1')

const mint = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({
    threadId: toThreadId('thread-1'),
    runId: toRunId('run-1'),
    epoch: 1,
    at: '2026-11-05T10:00:00.000Z',
    from: undefined,
    bodies,
  })

const snapshotOf = (params: Partial<SessionSnapshot>): SessionSnapshot => ({
  events: [],
  foldable: params.events ?? [],
  cursor: undefined,
  status: undefined,
  pending: EMPTY_PENDING,
  overlay: undefined,
  connection: ESessionConnection.Live,
  error: undefined,
  ...params,
})

const shapeOf = (snapshot: SessionSnapshot) =>
  sessionTranscriptOf(snapshot).items.map((item) => {
    if (item.kind === ETranscriptKind.Tools) {
      return [item.kind, item.calls.map((toolCall) => toolCall.label)]
    }
    if (item.kind === ETranscriptKind.User || item.kind === ETranscriptKind.Agent) {
      return [item.kind, item.text]
    }
    return [item.kind]
  })

const AGENT = 'thr_child'

const spawnWithHiddenEnding = (): RecordEvent[] =>
  mint([
    {
      type: 'agent-spawned',
      agentId: AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      mode: 'fresh',
    },
    { type: 'user-said', text: 'keep going' },
    {
      type: 'agent-ended',
      agentId: AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Finished,
      prose: 'Found 3 issues',
      turns: 2,
      toolCalls: 5,
    },
    {
      type: 'history-summarised',
      fromSeq: 2,
      throughSeq: 3,
      anchor: ECompactionAnchor.Prefix,
      summary: 'the middle',
    },
  ])

describe('a sub-agent whose ending a compaction span hides', () => {
  it('reads the ending from the foldable log, not from the visible events', () => {
    const all = spawnWithHiddenEnding()
    const visible = visibleEvents(all)
    expect(visible.map((event) => event.type)).not.toContain('agent-ended')
    const view = sessionTranscriptOf(snapshotOf({ events: visible, foldable: foldableEvents(all) }))
    expect(view.spawns.spawns[0]).toMatchObject({
      agentId: AGENT,
      status: EAgentStatus.Finished,
    })
  })

  it('stops the group card counting from the spawn time', () => {
    const all = spawnWithHiddenEnding()
    const view = sessionTranscriptOf(
      snapshotOf({ events: visibleEvents(all), foldable: foldableEvents(all) }),
    )
    const summary = spawnGroupSummaryOf({
      items: view.spawns.spawns,
      now: Date.parse('2026-11-06T10:00:00.000Z'),
    })
    expect(summary.running).toBe(false)
    expect(summary.counts).toBe('1 done')
    expect(summary.spanMs).toBe(0)
  })
})

describe('a browser call whose turn is running', () => {
  const click = () =>
    mint([
      {
        type: 'tool-called',
        callId: toCallId('call_browser'),
        name: 'browser',
        input: { action: 'click', tabId: 'tab_1' },
        ordinal: 0,
      },
    ])

  const labelOf = (status: SessionSnapshot['status']): string | undefined => {
    const events = click()
    const view = sessionTranscriptOf({
      events,
      foldable: events,
      pending: EMPTY_PENDING,
      overlay: undefined,
      status,
      toolOutputs: new Map(),
    })
    const card = view.items.find((item) => item.kind === ETranscriptKind.Browser)
    return card?.kind === ETranscriptKind.Browser ? card.group.actions[0]?.label : undefined
  }

  it('keeps waiting while its turn still runs', () => {
    expect(
      labelOf({
        state: ESessionStatus.RunningTool,
        lease: { epoch: 1, holderHostId: 1, live: true },
      }),
    ).toBe('Waiting for the browser')
  })

  it('does not keep waiting once the turn is over', () => {
    expect(labelOf(undefined)).toBe('Did not finish')
  })
})

describe('sessionTranscriptOf', () => {
  it('is empty for an empty session', () => {
    expect(sessionTranscriptOf(snapshotOf({})).items).toEqual([])
  })

  it('carries the last reply of an ended turn as an answer, not a live one', () => {
    const events = mint([
      { type: 'user-said', text: 'go' },
      { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'working' }] },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
      {
        type: 'turn-ended',
        turnId: 'turn-1',
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
      },
      { type: 'user-said', text: 'again' },
      { type: 'turn-started', turnId: 'turn-2', cause: ETurnCause.Input },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'still going' }] },
    ])
    const answers = events
      .filter((event) => event.type === 'assistant-said')
      .map((event) => event.id)

    expect([...sessionTranscriptOf(snapshotOf({ events })).answers]).toEqual([answers[1]])
  })

  it('keeps a teammate spawn row but leaves a sub-agent spawn to the feed', () => {
    const events = mint([
      {
        type: 'agent-spawned',
        agentId: toThreadId('thr_mate'),
        agentType: 'teammate',
        intent: 'Lexer rewrite',
        mode: EAgentStart.Fresh,
      },
      {
        type: 'agent-spawned',
        agentId: toThreadId('thr_child'),
        agentType: 'explore',
        intent: 'vault audit',
        mode: EAgentStart.Fresh,
      },
    ])

    const spawns = sessionTranscriptOf(snapshotOf({ events })).items.filter(
      (item) => item.kind === ETranscriptKind.Spawn,
    )

    expect(spawns.map((item) => item.kind === ETranscriptKind.Spawn && item.agentId)).toEqual([
      'thr_mate',
    ])
  })

  it('renders user messages, replies and tool runs from the event log', () => {
    const events = mint([
      { type: 'user-said', text: 'list files' },
      {
        type: 'tool-called',
        callId: call,
        name: 'bash',
        input: { command: 'ls' },
        ordinal: 0,
      },
      { type: 'tool-dispatched', callId: call, name: 'bash' },
      { type: 'tool-result', callId: call, name: 'bash', output: 'a.txt' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'One file.' }] },
    ])

    expect(shapeOf(snapshotOf({ events }))).toEqual([
      [ETranscriptKind.User, 'list files'],
      [ETranscriptKind.Tools, ['ls']],
      [ETranscriptKind.Agent, 'One file.'],
    ])
  })

  it('appends the open overlay as a streaming reply', () => {
    const events = mint([{ type: 'user-said', text: 'hi' }])
    const view = sessionTranscriptOf(
      snapshotOf({
        events,
        overlay: {
          key: { runId: 'run-1', step: 1, attempt: 0 },
          afterSeq: 1,
          blocks: [{ block: 't0', kind: EStreamBlockKind.Text, text: 'Hel' }],
          ended: false,
        },
      }),
    )

    expect(view.streaming).toBe(true)
    const last = view.items[view.items.length - 1]
    expect(last?.kind).toBe(ETranscriptKind.Agent)
    expect(last?.kind === ETranscriptKind.Agent && [last.text, last.streaming]).toEqual([
      'Hel',
      true,
    ])
  })

  it('stops streaming once the overlay step has ended', () => {
    const view = sessionTranscriptOf(
      snapshotOf({
        events: mint([{ type: 'user-said', text: 'hi' }]),
        overlay: {
          key: { runId: 'run-1', step: 1, attempt: 0 },
          afterSeq: 1,
          blocks: [{ block: 't0', kind: EStreamBlockKind.Text, text: 'Hello' }],
          ended: true,
        },
      }),
    )

    expect(view.streaming).toBe(false)
  })

  it('shows reasoning deltas as a live thinking row', () => {
    const view = sessionTranscriptOf(
      snapshotOf({
        events: mint([{ type: 'user-said', text: 'hi' }]),
        overlay: {
          key: { runId: 'run-1', step: 1, attempt: 0 },
          afterSeq: 1,
          blocks: [
            {
              block: 'r0',
              kind: EStreamBlockKind.Reasoning,
              text: 'Weighing options',
            },
          ],
          ended: false,
        },
      }),
    )

    const last = view.items[view.items.length - 1]
    expect(last?.kind === ETranscriptKind.Thought && [last.text, last.streaming]).toEqual([
      'Weighing options',
      true,
    ])
  })

  it('renders a recorded reasoning part as a settled thought', () => {
    const view = sessionTranscriptOf(
      snapshotOf({
        events: mint([
          { type: 'user-said', text: 'hi' },
          {
            type: 'assistant-said',
            parts: [
              { type: 'reasoning', text: 'Considered it.' },
              { type: 'text', text: 'Done.' },
            ],
          },
        ]),
      }),
    )

    const thought = view.items.find((item) => item.kind === ETranscriptKind.Thought)
    expect(thought?.kind === ETranscriptKind.Thought && [thought.text, thought.streaming]).toEqual([
      'Considered it.',
      false,
    ])
  })

  it('reveals only the gated prefix of the streaming reply', () => {
    const overlay = {
      key: { runId: 'run-1', step: 1, attempt: 0 },
      afterSeq: 1,
      blocks: [{ block: 't0', kind: EStreamBlockKind.Text, text: 'Hello world' }],
      ended: false,
    }
    const [step] = overlayStepOf(overlay)
    if (step === undefined) throw new Error('overlay produced no step')
    const key = runKey({
      stepId: step.stepId,
      kind: EBlockKind.Text,
      id: 't0',
    })

    expect(tailRunOfSteps({ steps: [step], events: [] })).toEqual({
      key,
      text: 'Hello world',
    })

    const view = sessionTranscriptOf({
      ...snapshotOf({
        events: mint([{ type: 'user-said', text: 'hi' }]),
        overlay,
      }),
      reveal: { key, revealed: 5 },
    })
    const last = view.items[view.items.length - 1]
    expect(last?.kind === ETranscriptKind.Agent && last.text).toBe('Hello')
  })

  it('carries an upload of a user message as an attachment on its item', () => {
    const upload = {
      uploadId: '11111111-1111-4111-8111-111111111111',
      pathname: 'composer-uploads/user-1/11111111-1111-4111-8111-111111111111/deploy.sh',
      name: 'deploy.sh',
      size: 12,
      mediaType: 'application/x-sh',
    }
    const events = mint([{ type: 'user-said', text: 'run it', uploads: [upload] }])

    const [item] = sessionTranscriptOf(snapshotOf({ events })).items

    expect(item?.kind === ETranscriptKind.User && item.attachments).toMatchObject([
      { id: upload.uploadId, name: 'deploy.sh', content: { store: 'upload' } },
    ])
  })

  it('shows an MCP sign-in as a row of its own, settled into signed in', () => {
    const events = mint([
      {
        type: 'mcp-sign-in-started',
        server: 'posthog',
        url: 'https://provider.test/authorize?client_id=c',
        expiresAt: '2026-11-05T10:10:00.000Z',
        sessionId: 's1',
      },
      { type: 'mcp-sign-in-resolved', server: 'posthog', result: 'connected', sessionId: 's1' },
    ])

    const [item] = sessionTranscriptOf(snapshotOf({ events })).items

    expect(item).toMatchObject({
      kind: ETranscriptKind.SignIn,
      subject: 'posthog',
      title: 'PostHog',
      sessionId: 's1',
      result: 'connected',
      text: 'signed in to the posthog MCP server',
    })
  })

  it('draws a pending operator request where the call parked, closed by its result', () => {
    const asked = [
      { type: 'user-said', text: 'ask me' },
      {
        type: 'tool-called',
        callId: call,
        name: 'operator_input',
        input: { prompt: 'the login code' },
        ordinal: 0,
      },
      { type: 'tool-dispatched', callId: call, name: 'operator_input' },
      {
        type: 'tool-parked',
        callId: call,
        name: 'operator_input',
        request: { kind: 'input', prompt: 'the login code' },
      },
    ] satisfies RecordEventBody[]
    const pending = sessionTranscriptOf(snapshotOf({ events: mint(asked) })).items
    const answered = sessionTranscriptOf(
      snapshotOf({
        events: mint([
          ...asked,
          {
            type: 'tool-result',
            callId: call,
            name: 'operator_input',
            output: { outcome: 'delivered', path: '/requests/call-1', bytes: 4 },
          },
        ]),
      }),
    ).items

    expect(pending.find((item) => item.kind === ETranscriptKind.Request)).toMatchObject({
      callId: 'call-1',
      prompt: 'the login code',
      state: 'pending',
    })
    expect(answered.find((item) => item.kind === ETranscriptKind.Request)).toMatchObject({
      state: 'delivered',
    })
  })

  it('keeps a sign-in row live until its resolution lands', () => {
    const events = mint([
      {
        type: 'mcp-sign-in-started',
        server: 'posthog',
        url: 'https://provider.test/authorize?client_id=c',
        sessionId: 's1',
      },
    ])

    const [item] = sessionTranscriptOf(snapshotOf({ events })).items

    expect(item).toMatchObject({
      kind: ETranscriptKind.SignIn,
      subject: 'posthog',
      title: 'PostHog',
      url: 'https://provider.test/authorize?client_id=c',
    })
  })
})

describe('a stopped turn in the transcript', () => {
  const stoppedRun = (): RecordEventBody[] => [
    { type: 'user-said', text: 'go' },
    { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
    {
      type: 'assistant-said',
      parts: [{ type: 'text', text: 'It was the' }],
      interrupted: true,
      stopped: true,
    },
    {
      type: 'turn-ended',
      turnId: 'turn-1',
      outcome: ETurnOutcome.Stopped,
      by: ETurnEndedBy.Operator,
    },
  ]

  it('carries the resume point on the cut reply', () => {
    const items = sessionTranscriptOf(snapshotOf({ events: mint(stoppedRun()) })).items
    const reply = items.find((item) => item.kind === ETranscriptKind.Agent)

    expect(reply?.kind === ETranscriptKind.Agent && reply.stopped).toBe(true)
    expect(reply?.kind === ETranscriptKind.Agent ? reply.resume : null).toEqual({
      kind: EResumePoint.Clean,
      discard: { fromSeq: 3, throughSeq: 3 },
    })
  })

  it('carries no resume point once the operator sends a message after the stop', () => {
    const items = sessionTranscriptOf(
      snapshotOf({ events: mint([...stoppedRun(), { type: 'user-said', text: 'carry on' }]) }),
    ).items
    const reply = items.find((item) => item.kind === ETranscriptKind.Agent)

    expect(reply?.kind === ETranscriptKind.Agent ? reply.resume : null).toEqual({
      kind: EResumePoint.NotResumable,
      because: 'A message follows the stop; the turn continues from it.',
    })
  })

  it('takes the resume point from the retained log, not the visible window', () => {
    const answered = mint([...stoppedRun(), { type: 'user-said', text: 'carry on' }])
    const view = sessionTranscriptOf(
      snapshotOf({ events: answered.slice(0, -1), foldable: answered }),
    )
    const reply = view.items.find((item) => item.kind === ETranscriptKind.Agent)

    expect(reply?.kind === ETranscriptKind.Agent ? reply.resume : null).toEqual({
      kind: EResumePoint.NotResumable,
      because: 'A message follows the stop; the turn continues from it.',
    })
  })

  it('carries no resume point on a turn that finished', () => {
    const items = sessionTranscriptOf(
      snapshotOf({
        events: mint([
          { type: 'user-said', text: 'go' },
          { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
          { type: 'assistant-said', parts: [{ type: 'text', text: 'Done.' }] },
          {
            type: 'turn-ended',
            turnId: 'turn-1',
            outcome: ETurnOutcome.Completed,
            by: ETurnEndedBy.Agent,
          },
        ]),
      }),
    ).items

    expect(items.some((item) => item.kind === ETranscriptKind.Agent && item.resume != null)).toBe(
      false,
    )
  })
})
