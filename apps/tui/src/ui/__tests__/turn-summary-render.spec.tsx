import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React from 'react'

import type { WorkSegmentSummary } from '@dltech/atlas-client/transcript'

import { TurnEndedBlock } from '../components/blocks/turn-ended-block'
import { EWorkingVerb, WorkingLine } from '../components/working-line'
import { teardown } from '../markdown/__tests__/harness'
import { glyph } from '../theme'

const WIDE = { width: 120, height: 6 }

async function shown(node: React.ReactNode): Promise<string> {
  const setup = await testRender(<box flexDirection="column">{node}</box>, WIDE)
  try {
    await setup.flush()
    return setup.captureCharFrame()
  } finally {
    await teardown(setup)
  }
}

const summary = (over: Partial<WorkSegmentSummary> = {}): WorkSegmentSummary => ({
  actions: 'Read 4 files, ran 2 commands',
  failures: 0,
  live: null,
  ...over,
})

describe('the turn-end line says what the turn did', () => {
  it('reads the actions after the elapsed time', async () => {
    const frame = await shown(
      <TurnEndedBlock
        durationMs={12_000}
        outputTokens={3200}
        endedAt="2026-12-14T14:02:00.000Z"
        interrupted={false}
        summary={summary()}
      />,
    )

    expect(frame).toContain('Worked for 12s, read 4 files, ran 2 commands')
    expect(frame).toContain('tokens')
  })

  it('carries the failures in the error colour beside the actions', async () => {
    const frame = await shown(
      <TurnEndedBlock
        durationMs={12_000}
        outputTokens={3200}
        endedAt="2026-12-14T14:02:00.000Z"
        interrupted={false}
        summary={summary({ failures: 2 })}
      />,
    )

    expect(frame).toContain('read 4 files, ran 2 commands')
    expect(frame).toContain(`${glyph.failed} 2 failed`)
  })

  it('stays quiet when the turn only thought', async () => {
    const frame = await shown(
      <TurnEndedBlock
        durationMs={12_000}
        outputTokens={0}
        endedAt=""
        interrupted={false}
        summary={summary({ actions: 'Thought' })}
      />,
    )

    expect(frame).toContain('Worked for 12s')
    expect(frame).not.toContain('thought')
    expect(frame).not.toContain('failed')
  })

  it('summarises a stopped turn the same way', async () => {
    const frame = await shown(
      <TurnEndedBlock
        durationMs={12_000}
        outputTokens={0}
        endedAt=""
        interrupted
        summary={summary()}
      />,
    )

    expect(frame).toContain('Stopped after 12s, read 4 files, ran 2 commands')
  })
})

describe('the working line says what runs now', () => {
  it('reads the live label after the elapsed time', async () => {
    const frame = await shown(
      <WorkingLine
        elapsedMs={12_000}
        outputTokens={0}
        interrupting={false}
        verb={EWorkingVerb.Working}
        live="Running bun test"
      />,
    )

    expect(frame).toContain('Working for 12s, running bun test')
    expect(frame).toContain('esc to interrupt')
  })

  it('does not repeat the verb when the live label is the same word', async () => {
    const frame = await shown(
      <WorkingLine
        elapsedMs={12_000}
        outputTokens={0}
        interrupting={false}
        verb={EWorkingVerb.Thinking}
        live="Thinking"
      />,
    )

    expect(frame).toContain('Thinking for 12s')
    expect(frame).not.toContain('thinking')
  })

  it('leaves the plain line alone when nothing is running', async () => {
    const frame = await shown(
      <WorkingLine
        elapsedMs={12_000}
        outputTokens={0}
        interrupting={false}
        verb={EWorkingVerb.Working}
        live={null}
      />,
    )

    expect(frame).toContain('Working for 12s (esc to interrupt)')
  })
})
