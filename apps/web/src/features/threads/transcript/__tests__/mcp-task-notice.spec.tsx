import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { ECallState, openTaskCallIdsOf } from '@dltech/atlas-client/transcript'
import {
  chainEvents,
  EMcpTaskOutcome,
  EMPTY_PENDING,
  toCallId,
  toRunId,
  toThreadId,
} from '@dltech/atlas-core'
import { sessionTranscriptOf } from '@/features/sessions/data/session-transcript'
import { ENoticeTone, ETranscriptKind } from '../../data/transcript-kind'
import { toolCallItemsOf } from '../../data/transcript-tools'
import { TranscriptNotice } from '../transcript-notice'
import { ToolRow } from '../transcript-tool-row'

const taskNotice = ({ outcome, text }: { outcome: EMcpTaskOutcome; text: string }) => {
  const startedAt = '2026-12-28T15:04:00.000Z'
  const events = chainEvents({
    threadId: toThreadId('thread-1'),
    runId: toRunId('run-1'),
    epoch: 1,
    at: startedAt,
    from: undefined,
    bodies: [
      { type: 'assistant-said', parts: [{ type: 'text', text: 'Checking the request.' }] },
      {
        type: 'mcp-task-ended',
        taskId: 'task-1',
        server: 'cubix-hosts',
        tool: 'check_request',
        toolCallId: 'c1',
        startedAt,
        outcome,
        text,
      },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'Done.' }] },
    ],
  })
  const { items } = sessionTranscriptOf({
    events,
    foldable: events,
    pending: EMPTY_PENDING,
    overlay: undefined,
    toolOutputs: new Map(),
    status: undefined,
  })
  expect(items.map((row) => row.kind)).toEqual([
    ETranscriptKind.Agent,
    ETranscriptKind.Notice,
    ETranscriptKind.Agent,
  ])
  const item = items[1]
  if (item?.kind !== ETranscriptKind.Notice) throw new Error('Missing MCP task notice')
  const pod = { phase: undefined, sandboxReason: undefined, agent37Status: undefined }
  return { item, html: renderToStaticMarkup(<TranscriptNotice item={item} now={0} pod={pod} />) }
}

describe('MCP task call', () => {
  it('gives the server note priority over the waiting label and reserves its width on small screens', () => {
    const [call] = toolCallItemsOf({
      openTaskCallIds: openTaskCallIdsOf([{ toolCallId: 'c1' }]),
      calls: [
        {
          callId: toCallId('c1'),
          name: 'mcp__cubix-hosts__check_request',
          input: {},
          output: {},
          modelText: '',
          state: ECallState.Ok,
          waiting: true,
          at: null,
          settledAt: null,
          note: null,
          attachments: [],
        },
      ],
    })
    if (call === undefined) throw new Error('Missing task call')
    const html = renderToStaticMarkup(<ToolRow call={call} onOpenChanges={null} />)
    expect(html).toContain('Running on the server')
    expect(html).not.toContain('Waiting')
    expect(html).toContain('data-server-task="true"')
    expect(html).toContain('trace-description]]:flex-none')
    expect(html).toContain('title="Cubix Hosts Check request"')
  })
})

describe('MCP task notices', () => {
  it.each([
    [EMcpTaskOutcome.Completed, ENoticeTone.Ok, 'Cubix Hosts finished check_request'],
    [EMcpTaskOutcome.Failed, ENoticeTone.Failed, 'Cubix Hosts: check_request failed'],
    [EMcpTaskOutcome.Cancelled, ENoticeTone.Quiet, 'Cubix Hosts canceled check_request'],
    [
      EMcpTaskOutcome.Stopped,
      ENoticeTone.Quiet,
      'You stopped tracking check_request on Cubix Hosts',
    ],
    [
      EMcpTaskOutcome.Unknown,
      ENoticeTone.Attention,
      'Atlas lost track of check_request on Cubix Hosts',
    ],
  ] as const)(
    'renders the %s notice in place with no disclosure for blank output',
    (outcome, tone, title) => {
      const { item, html } = taskNotice({ outcome, text: '  \n' })
      expect(item).toMatchObject({ title, tone, body: '' })
      expect(html).toContain(title)
      expect(html).not.toContain('trace-collapsible-trigger')
      expect(html).not.toContain('printed nothing')
    },
  )

  it('offers a disclosure for the server’s exact output', () => {
    const text = 'Approved.\nPlayer limit set to 24.'
    const { item, html } = taskNotice({ outcome: EMcpTaskOutcome.Completed, text })
    expect(item.body).toBe(text)
    expect(html).toContain('trace-collapsible-trigger')
  })
})
