import { describe, expect, it } from 'bun:test'

import { EMcpTaskOutcome } from '@dltech/atlas-core'
import {
  EAuthor,
  EEntryKind,
  EMcpTaskEndingTone,
  type McpTaskEndedEntry,
  mcpTaskEndedLine,
} from '@dltech/atlas-client/transcript'

import { noticeFieldsOf } from '../notice-fields'
import { noticeRowOf } from '../notice-rows'
import { ENoticeTone, ERowKind, rowsOf } from '../rows'

const SERVER = 'cubix-hosts'
const TOOL = 'check_request'

const ended = (overrides: Partial<McpTaskEndedEntry>): McpTaskEndedEntry => ({
  kind: EEntryKind.McpTaskEnded,
  author: EAuthor.Model,
  key: 'mcp-ended',
  text: mcpTaskEndedLine({ server: SERVER, tool: TOOL, outcome: EMcpTaskOutcome.Completed }),
  server: SERVER,
  tool: TOOL,
  toolCallId: 'call_1',
  tone: EMcpTaskEndingTone.Ok,
  output: 'Approved. Player limit set to 24.',
  opens: true,
  failed: false,
  ...overrides,
})

const fieldsOf = (entry: McpTaskEndedEntry) => noticeFieldsOf({ entry, now: 0 })

describe('the notice of an MCP task that ended', () => {
  it('says the server finished the tool', () => {
    expect(fieldsOf(ended({}))).toEqual({
      title: 'Cubix Hosts finished check_request',
      body: 'Approved. Player limit set to 24.',
      tone: ENoticeTone.Ok,
    })
  })

  it('says the tool failed, in the failed tone', () => {
    const entry = ended({
      text: mcpTaskEndedLine({ server: SERVER, tool: TOOL, outcome: EMcpTaskOutcome.Failed }),
      tone: EMcpTaskEndingTone.Failed,
      failed: true,
    })
    expect(fieldsOf(entry)).toEqual({
      title: 'Cubix Hosts: check_request failed',
      body: 'Approved. Player limit set to 24.',
      tone: ENoticeTone.Failed,
    })
  })

  it('says the server canceled the tool, quietly', () => {
    const entry = ended({
      text: mcpTaskEndedLine({ server: SERVER, tool: TOOL, outcome: EMcpTaskOutcome.Cancelled }),
      tone: EMcpTaskEndingTone.Quiet,
    })
    expect(fieldsOf(entry)).toMatchObject({
      title: 'Cubix Hosts canceled check_request',
      tone: ENoticeTone.Quiet,
    })
  })

  it('says the operator stopped tracking it', () => {
    const entry = ended({
      text: mcpTaskEndedLine({ server: SERVER, tool: TOOL, outcome: EMcpTaskOutcome.Stopped }),
      tone: EMcpTaskEndingTone.Quiet,
    })
    expect(fieldsOf(entry)).toMatchObject({
      title: 'You stopped tracking check_request on Cubix Hosts',
      tone: ENoticeTone.Quiet,
    })
  })

  it('says Atlas lost track of an outcome it does not know', () => {
    const entry = ended({
      text: mcpTaskEndedLine({ server: SERVER, tool: TOOL, outcome: 'teleported' }),
      tone: EMcpTaskEndingTone.Attention,
    })
    expect(fieldsOf(entry)).toMatchObject({
      title: 'Atlas lost track of check_request on Cubix Hosts',
      tone: ENoticeTone.Attention,
    })
  })

  it('does not open when the server sent no text', () => {
    const entry = ended({ output: '', opens: false })
    expect(fieldsOf(entry)).toMatchObject({ body: '' })
  })

  it('keeps its place in the transcript instead of folding into a background run', () => {
    const row = noticeRowOf({ entry: ended({}), at: '2026-12-28T15:01:49.000Z' })
    expect(row).toMatchObject({
      kind: ERowKind.Notice,
      title: 'Cubix Hosts finished check_request',
      body: 'Approved. Player limit set to 24.',
      tone: ENoticeTone.Ok,
    })
    expect(row?.shellEnded).toBeUndefined()
  })

  it('renders a row for a task that ended without text', () => {
    const rows = rowsOf({ entries: [ended({ output: '', opens: false })], working: false })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: ERowKind.Notice, body: '' })
  })
})
