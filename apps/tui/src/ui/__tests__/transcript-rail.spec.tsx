import { parseColor } from '@opentui/core'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act } from 'react'

import { EPromptStep } from '@dltech/atlas-client/transcript'
import { clocked, said } from '@dltech/atlas-client/transcript-tool-fixture'

import { deriveTranscript } from '../../store'
import { RAIL_HEAD } from '../borders'
import { Transcript } from '../components/transcript'
import { grammarsReady, teardown } from '../markdown/__tests__/harness'
import { theme } from '../theme'
import { stepPrompt } from '../transcript-rail-store'
import { frameWhen } from './waiting'
import {
  CWD,
  drawn,
  FIRST_ASK,
  HEIGHT,
  NOW,
  ONCE_SPOKEN,
  RAILED,
  SECOND_ASK,
  THIRD_ASK,
} from './transcript-fixture'

await grammarsReady()

const WIDTH = 80

const TICK = /^[━─] /

type Setup = Awaited<ReturnType<typeof testRender>>

const mount = async (node: React.ReactNode): Promise<Setup> => {
  const setup = await testRender(
    <box flexDirection="column" width={WIDTH} height={HEIGHT}>
      {node}
    </box>,
    { width: WIDTH, height: HEIGHT },
  )
  await drawn(setup)
  return setup
}

const mountRailed = (): Promise<Setup> =>
  mount(<Transcript model={RAILED} width={WIDTH} now={NOW} cwd={CWD} />)

const AT = '2026-08-26T12:00:00.000Z'

const WINDOWED = deriveTranscript({
  events: clocked(
    Array.from({ length: 120 }, (_, index) => [
      {
        draft: {
          type: 'user-said' as const,
          text: `message ${String(index + 1).padStart(4, '0')}`,
        },
        at: AT,
      },
      { draft: said(`reply ${index + 1}`), at: AT },
    ]).flat(),
  ),
  signals: [],
})

const tickRows = (frame: string): number[] =>
  frame.split('\n').flatMap((row, index) => (TICK.test(row) ? [index] : []))

const firstRows = (frame: string, count: number): string =>
  frame.split('\n').slice(0, count).join('\n')

const step = async (setup: Setup, direction: EPromptStep): Promise<string> => {
  await act(async () => {
    stepPrompt(direction)
    await setup.flush()
  })
  return drawn(setup)
}

describe('the transcript rail', () => {
  it('draws one tick per operator message down the left edge', async () => {
    const setup = await mountRailed()

    try {
      expect(tickRows(setup.captureCharFrame())).toHaveLength(3)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('paints the messages on screen bright and the rest dim', async () => {
    const setup = await mountRailed()

    try {
      await step(setup, EPromptStep.Previous)
      const spans = setup
        .captureSpans()
        .lines.flatMap((line) =>
          line.spans.filter((span) => span.text.includes('━') || span.text.includes('─')),
        )
      const onScreen = spans.filter((span) => span.text.includes('━'))
      const offScreen = spans.filter((span) => span.text.includes('─'))

      expect(onScreen.length).toBeGreaterThan(0)
      expect(offScreen.length).toBeGreaterThan(0)
      expect(onScreen.every((span) => span.fg.equals(parseColor(theme.accent)))).toBe(true)
      expect(offScreen.every((span) => span.fg.equals(parseColor(theme.dim)))).toBe(true)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('stays out of the way until there are two messages to walk', async () => {
    const setup = await mount(<Transcript model={ONCE_SPOKEN} width={WIDTH} now={NOW} cwd={CWD} />)

    try {
      const frame = setup.captureCharFrame()
      expect(tickRows(frame)).toEqual([])
      expect(frame.split('\n')[0]).not.toMatch(TICK)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('names the message under the pointer and washes its row', async () => {
    const setup = await mountRailed()

    try {
      const [first] = tickRows(setup.captureCharFrame())
      expect(first).toBeDefined()
      expect(setup.captureCharFrame()).not.toContain(FIRST_ASK)

      await act(async () => {
        await setup.mockMouse.moveTo(0, first ?? 0)
      })
      await setup.flush()

      expect(setup.captureCharFrame()).toContain(FIRST_ASK)
      const row = setup.captureSpans().lines[first ?? 0]
      const painted = row?.spans.find((span) => span.text.includes('━') || span.text.includes('─'))
      expect(painted?.bg.equals(parseColor(theme.selectedBg))).toBe(true)

      await act(async () => {
        await setup.mockMouse.moveTo(WIDTH - 1, first ?? 0)
      })
      await setup.flush()

      expect(setup.captureCharFrame()).not.toContain(FIRST_ASK)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('puts the message on a clicked tick at the top of the transcript', async () => {
    const setup = await mountRailed()

    try {
      const [first] = tickRows(setup.captureCharFrame())
      expect(first).toBeDefined()

      await act(async () => {
        await setup.mockMouse.click(0, first ?? 0)
        await setup.flush()
      })
      const landed = await drawn(setup)

      expect(firstRows(landed, 3)).toContain(FIRST_ASK)
      expect(firstRows(landed, 3)).not.toContain(THIRD_ASK)
      expect(firstRows(landed, 3).split('\n')[1]).not.toContain(`${RAIL_HEAD}${RAIL_HEAD}`)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('walks to the message before and after the top of the view', async () => {
    const setup = await mountRailed()

    try {
      const tail = setup.captureCharFrame()
      expect(tail).not.toContain(THIRD_ASK)

      const previous = await step(setup, EPromptStep.Previous)
      expect(firstRows(previous, 3)).toContain(THIRD_ASK)

      const before = await step(setup, EPromptStep.Previous)
      expect(firstRows(before, 3)).toContain(SECOND_ASK)

      const next = await step(setup, EPromptStep.Next)
      expect(firstRows(next, 3)).toContain(THIRD_ASK)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('jumps into a transcript whose first message is windowed out', async () => {
    const setup = await mount(<Transcript model={WINDOWED} width={WIDTH} now={NOW} cwd={CWD} />)

    try {
      const [first] = tickRows(setup.captureCharFrame())
      expect(first).toBe(0)

      await act(async () => {
        await setup.mockMouse.click(0, 0)
        await setup.flush()
      })
      const landed = await frameWhen({
        setup,
        holds: (frame) => frame.includes('message 0001'),
        describe: 'the first message, mounted after the jump',
      })

      expect(landed).toContain('message 0001')
    } finally {
      await teardown(setup)
    }
  }, 60_000)
})
