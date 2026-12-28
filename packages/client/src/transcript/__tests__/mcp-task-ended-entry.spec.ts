import { describe, expect, it } from 'bun:test'

import { EMcpTaskOutcome, type Event, type RecordEventBody } from '@dltech/atlas-core'

import { durableEntries } from '../durable-entries'
import { EMcpTaskEndingTone } from '../mcp-task-ended-line'
import { createTranscriptFold } from '../transcript-fold'
import { EEntryKind, type McpTaskEndedEntry } from '../transcript-model'
import { applyPage, EMPTY_WINDOW } from '../../stream/session-window'
import { transcriptEventsOf } from '../../stream/transcript-events'
import { headOf, mintEvents } from '../../stream/__tests__/support'

const ended = (over: Record<string, unknown> = {}): RecordEventBody =>
  ({
    type: 'mcp-task-ended',
    server: 'cubix-hosts',
    tool: 'check_request',
    taskId: 'task-1',
    toolCallId: 'call-1',
    startedAt: '2026-12-28T15:01:46.000Z',
    outcome: EMcpTaskOutcome.Completed,
    text: '',
    ...over,
  }) as RecordEventBody

const said = (text: string): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

const mcpEntries = (events: readonly Event[]): McpTaskEndedEntry[] =>
  durableEntries({ events }).filter(
    (entry): entry is McpTaskEndedEntry => entry.kind === EEntryKind.McpTaskEnded,
  )

const entriesOf = (bodies: readonly RecordEventBody[]): McpTaskEndedEntry[] =>
  mcpEntries(transcriptEventsOf(mintEvents({ bodies })))

const onlyText = (over: Record<string, unknown>): string => {
  const [entry] = entriesOf([ended(over)])
  return entry?.text ?? 'missing'
}

describe('a task ending reaches the transcript once', () => {
  it('shows the line at its place in the timeline', () => {
    const events = transcriptEventsOf(
      mintEvents({ bodies: [said('checking'), ended(), said('done')] }),
    )

    const kinds = durableEntries({ events }).map((entry) => entry.kind)

    expect(kinds).toEqual([EEntryKind.ModelSaid, EEntryKind.McpTaskEnded, EEntryKind.ModelSaid])
  })

  it('keeps the line when the client folds the log again', () => {
    const events = transcriptEventsOf(mintEvents({ bodies: [ended(), said('done')] }))
    const fold = createTranscriptFold()

    fold({ events })
    const after = fold({ events })

    expect(after.filter((entry) => entry.kind === EEntryKind.McpTaskEnded)).toHaveLength(1)
  })

  it('adds no second line when a page repeats an event the client already holds', () => {
    const first = mintEvents({ bodies: [ended(), said('checking')] })
    const page = mintEvents({ bodies: [said('done')], from: headOf(first) })

    const window = applyPage({
      window: EMPTY_WINDOW,
      page: { events: [...first, ...page], head: headOf(page) },
    })

    expect(mcpEntries(transcriptEventsOf(window.events))).toHaveLength(1)
  })
})

describe('the line for each outcome', () => {
  it('says the server finished the tool', () => {
    expect(onlyText({ outcome: EMcpTaskOutcome.Completed })).toBe(
      'cubix-hosts finished check_request',
    )
  })

  it('says the tool failed', () => {
    expect(onlyText({ outcome: EMcpTaskOutcome.Failed })).toBe('cubix-hosts: check_request failed')
  })

  it('says the server cancelled the tool', () => {
    expect(onlyText({ outcome: EMcpTaskOutcome.Cancelled })).toBe(
      'cubix-hosts cancelled check_request',
    )
  })

  it('says the operator stopped tracking it', () => {
    expect(onlyText({ outcome: EMcpTaskOutcome.Stopped })).toBe(
      'You stopped tracking check_request on cubix-hosts',
    )
  })

  it('says Atlas lost track of it', () => {
    expect(onlyText({ outcome: EMcpTaskOutcome.Unknown })).toBe(
      'Atlas lost track of check_request on cubix-hosts',
    )
  })

  it('falls back to the lost-track line for an outcome this client does not know', () => {
    expect(onlyText({ outcome: 'restarted' })).toBe(
      'Atlas lost track of check_request on cubix-hosts',
    )
  })
})

describe('what the line opens to', () => {
  it('opens to the server text when the server said something', () => {
    const [entry] = entriesOf([ended({ text: 'Approved. Limit is 24.' })])

    expect(entry).toMatchObject({
      output: 'Approved. Limit is 24.',
      opens: true,
    })
  })

  it('does not open when the server said nothing', () => {
    const [entry] = entriesOf([ended({ text: '  \n' })])

    expect(entry).toMatchObject({ output: '  \n', opens: false })
  })
})

describe('the tone of the line', () => {
  it('is ok when the task completed', () => {
    const [entry] = entriesOf([ended()])

    expect(entry?.failed).toBe(false)
    expect(entry?.tone).toBe(EMcpTaskEndingTone.Ok)
  })

  it('is failed when the task failed', () => {
    const [entry] = entriesOf([ended({ outcome: EMcpTaskOutcome.Failed })])

    expect(entry?.failed).toBe(true)
    expect(entry?.tone).toBe(EMcpTaskEndingTone.Failed)
  })

  it('is quiet when the operator stopped it', () => {
    const [entry] = entriesOf([ended({ outcome: EMcpTaskOutcome.Stopped })])

    expect(entry?.failed).toBe(false)
    expect(entry?.tone).toBe(EMcpTaskEndingTone.Quiet)
  })

  it('is attention when Atlas lost track of it', () => {
    const [entry] = entriesOf([ended({ outcome: EMcpTaskOutcome.Unknown })])

    expect(entry?.tone).toBe(EMcpTaskEndingTone.Attention)
  })
})
