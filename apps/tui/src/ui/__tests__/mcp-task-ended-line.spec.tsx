import { parseColor } from '@opentui/core'
import { EMcpTaskOutcome } from '@dltech/atlas-core'
import {
  durableEntries,
  EMcpTaskEndingTone,
  EEntryKind,
  type McpTaskEndedEntry,
} from '@dltech/atlas-client/transcript'
import { log } from '@dltech/atlas-client/transcript-fixture'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'

import { isExpandable } from '../../store/expandable'
import { EntryView } from '../components/entry-view'
import { teardown } from '../markdown/__tests__/harness'
import { theme } from '../theme'

const WIDTH = 78

const HEIGHT = 12

type Setup = Awaited<ReturnType<typeof testRender>>

const event = (over: Record<string, unknown> = {}) => ({
  type: 'mcp-task-ended' as const,
  server: 'cubix',
  tool: 'check_request',
  taskId: 'task-1',
  toolCallId: 'call-1',
  startedAt: '2026-12-28T12:00:00.000Z',
  outcome: EMcpTaskOutcome.Completed,
  text: 'Approved. Player limit set to 24.',
  ...over,
})

const entryOf = (over: Record<string, unknown> = {}): McpTaskEndedEntry => {
  const entry = durableEntries({ events: log([event(over)]) }).find(
    (candidate): candidate is McpTaskEndedEntry => candidate.kind === EEntryKind.McpTaskEnded,
  )
  if (entry === undefined) throw new Error('no MCP task entry was projected')
  return entry
}

async function mount(entry: McpTaskEndedEntry, expanded?: boolean): Promise<Setup> {
  return testRender(<EntryView entry={entry} width={WIDTH} {...(expanded ? { expanded } : {})} />, {
    width: WIDTH,
    height: HEIGHT,
  })
}

const fgOfHeading = (setup: Setup): string => {
  const line = setup
    .captureSpans()
    .lines.find((row) => row.spans.some((span) => span.text.trim() !== ''))
  const span = line?.spans.find((candidate) => candidate.text.trim() !== '')
  if (span === undefined) throw new Error('nothing was painted')
  return span.fg.toInts().join(',')
}

const colorOf = (hex: string): string => parseColor(hex).toInts().join(',')

describe('the line an MCP task leaves in the transcript', () => {
  it('says the server finished the tool', async () => {
    const entry = entryOf()
    const setup = await mount(entry)

    try {
      await setup.flush()
      expect(setup.captureCharFrame()).toContain('Cubix finished check_request')
    } finally {
      await teardown(setup)
    }
  })

  it('marks a failure as a failure, and opens to what the server said', async () => {
    const entry = entryOf({ outcome: 'failed', text: 'The approval request expired.' })
    const setup = await mount(entry, true)

    try {
      await setup.flush()
      const frame = setup.captureCharFrame()

      expect(frame).toContain('Cubix: check_request failed')
      expect(frame).toContain('The approval request expired.')
      expect(fgOfHeading(setup)).toBe(colorOf(theme.error))
    } finally {
      await teardown(setup)
    }
  })

  it('says the operator stopped it, quietly', async () => {
    const entry = entryOf({ outcome: 'stopped', text: '' })
    const setup = await mount(entry)

    try {
      await setup.flush()

      expect(setup.captureCharFrame()).toContain('You stopped tracking check_request on Cubix')
      expect(fgOfHeading(setup)).toBe(colorOf(theme.hint))
    } finally {
      await teardown(setup)
    }
  })

  it('says the server canceled it', async () => {
    const entry = entryOf({ outcome: 'cancelled', text: '' })
    const setup = await mount(entry)

    try {
      await setup.flush()
      expect(setup.captureCharFrame()).toContain('Cubix canceled check_request')
    } finally {
      await teardown(setup)
    }
  })

  it('falls back to the lost-track line for an outcome this client does not know', async () => {
    const entry = entryOf({ outcome: 'exploded' })
    const setup = await mount(entry)

    try {
      await setup.flush()

      expect(setup.captureCharFrame()).toContain('Atlas lost track of check_request on Cubix')
      expect(entry.tone).toBe(EMcpTaskEndingTone.Attention)
      expect(fgOfHeading(setup)).toBe(colorOf(theme.warn))
    } finally {
      await teardown(setup)
    }
  })

  it('offers no fold when the server said nothing', async () => {
    const entry = entryOf({ outcome: 'completed', text: '' })
    const setup = await mount(entry)

    try {
      await setup.flush()

      expect(setup.captureCharFrame()).not.toContain('↵ output')
      expect(isExpandable(entry)).toBe(false)
    } finally {
      await teardown(setup)
    }
  })

  it('offers the fold, and counts the line as expandable, when it has text', async () => {
    const entry = entryOf()

    expect(isExpandable(entry)).toBe(true)

    const setup = await mount(entry)
    try {
      await setup.flush()
      expect(setup.captureCharFrame()).toContain('↵ output')
      expect(setup.captureCharFrame()).not.toContain('Approved. Player limit')
    } finally {
      await teardown(setup)
    }
  })
})
