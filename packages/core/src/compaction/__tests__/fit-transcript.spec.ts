import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import { toCallId, toThreadId } from '../../events/ids'
import {
  TRANSCRIPT_PAYLOAD_LIMIT,
  transcriptForWindow,
  transcriptReserveCharsOf,
} from '../fit-transcript'

const letters = (size: number, letter = 'x'): string => letter.repeat(size)

const toolRun = (size: number) =>
  log([
    {
      type: 'tool-called',
      name: 'read',
      callId: toCallId('call-1'),
      ordinal: 1,
      input: { path: 'big.ts' },
    },
    { type: 'tool-result', name: 'read', callId: toCallId('call-1'), output: letters(size) },
  ])

const agentReport = (size: number) => ({
  type: 'agent-reported' as const,
  agentId: toThreadId('thread-child'),
  agentType: 'Explore',
  intent: 'read the parser',
  prose: letters(size, 'a'),
})

const budgetOf = (windowTokens: number): number => transcriptReserveCharsOf({ windowTokens })

describe('transcriptForWindow', () => {
  it('keeps the 20k tool payload when the window is unknown', () => {
    const text = transcriptForWindow({ events: toolRun(50_000), throughSeq: 2, windowTokens: null })

    expect(TRANSCRIPT_PAYLOAD_LIMIT).toBe(20_000)
    expect(text.length).toBeGreaterThan(20_000)
    expect(text.length).toBeLessThan(50_000)
  })

  it('lowers the tool payload until the transcript fits the window', () => {
    const text = transcriptForWindow({
      events: toolRun(50_000),
      throughSeq: 2,
      windowTokens: 12_000,
    })

    expect(text.length).toBeLessThanOrEqual(budgetOf(12_000))
    expect(text).toContain('read returned')
    expect(text).not.toContain(letters(TRANSCRIPT_PAYLOAD_LIMIT))
  })

  it('shortens the agent texts, never the operator message, when prose alone does not fit', () => {
    const events = log([
      agentReport(30_000),
      { type: 'user-said', text: letters(4_000, 'o') },
      { type: 'assistant-said', parts: [{ type: 'text', text: letters(30_000, 'r') }] },
    ])
    const text = transcriptForWindow({ events, throughSeq: 3, windowTokens: 12_000 })

    expect(text.length).toBeLessThanOrEqual(budgetOf(12_000))
    expect(text).toContain(letters(4_000, 'o'))
    expect(text).not.toContain(letters(30_000, 'r'))
  })

  it('returns the whole transcript when it already fits', () => {
    const events = log([
      { type: 'user-said', text: 'the whole request' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'the whole answer' }] },
    ])
    const text = transcriptForWindow({ events, throughSeq: 2, windowTokens: 1_000_000 })

    expect(text).toContain('the whole request')
    expect(text).toContain('the whole answer')
  })

  it('budgets three characters per token, because JSON and code are denser', () => {
    expect(budgetOf(12_000)).toBe(3 * (12_000 - 8_000))
  })

  it('leaves room for the carried request that goes before the transcript', () => {
    const carriedChars = 4_000

    const text = transcriptForWindow({
      events: toolRun(50_000),
      throughSeq: 2,
      windowTokens: 12_000,
      carriedChars,
    })

    expect(text.length).toBeLessThanOrEqual(budgetOf(12_000) - carriedChars)
  })

  it('still returns text when the window is smaller than the reserve', () => {
    const events = log([{ type: 'user-said', text: 'the request' }])
    const text = transcriptForWindow({ events, throughSeq: 1, windowTokens: 1_000 })

    expect(text).toContain('the request')
  })
})
