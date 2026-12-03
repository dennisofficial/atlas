import { RGBA } from '@opentui/core'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act } from 'react'

import { clocked, said } from '@dltech/atlas-client/transcript-tool-fixture'

import { deriveTranscript } from '../../store'
import { Transcript } from '../components/transcript'
import { grammarsReady, teardown } from '../markdown/__tests__/harness'
import { theme } from '../theme'
import { CWD, drawn, FIRST_ASK, HEIGHT, NOW, RAILED } from './transcript-fixture'

await grammarsReady()

const WIDTH = 80

const WIDE = 100

const SLAB_ROWS = 12

const TICK = /^[━─] /

const RAIL = '┃'

const HEAD = '╻'

const TAIL = '╹'

const PANEL_BG = RGBA.fromHex(theme.panelBg).toInts().join(',')

const OPERATOR_FG = RGBA.fromHex(theme.userFg).toInts().join(',')

const AT = '2026-08-26T12:00:00.000Z'

const LONG_ASK = Array.from(
  { length: 30 },
  (_, index) => `sentence ${index + 1} of the message that has to be cut`,
).join(' ')

const LONG_ASKED = deriveTranscript({
  events: clocked([
    { draft: { type: 'user-said' as const, text: LONG_ASK }, at: AT },
    { draft: said('a short reply'), at: AT },
    { draft: { type: 'user-said' as const, text: 'a second message' }, at: AT },
    { draft: said('another reply'), at: AT },
  ]),
  signals: [],
})

const PLAN = [
  'Here is the plan I want you to follow for the upload path.',
  '',
  'First, stream the part straight into the store instead of buffering it in memory.',
  '',
  'Then retry the whole part on a 5xx, never on a 4xx.',
  '',
  'Keep the progress rows in the transcript so I can see each part land.',
].join('\n')

const PLAN_ASKED = deriveTranscript({
  events: clocked([
    { draft: { type: 'user-said' as const, text: PLAN }, at: AT },
    { draft: said('a short reply'), at: AT },
    { draft: { type: 'user-said' as const, text: 'a second message' }, at: AT },
    { draft: said('another reply'), at: AT },
  ]),
  signals: [],
})

type Setup = Awaited<ReturnType<typeof testRender>>

type Cell = { char: string; fg: string; bg: string }

const mountAt = async (args: { node: React.ReactNode; width: number }): Promise<Setup> => {
  const setup = await testRender(
    <box flexDirection="column" width={args.width} height={HEIGHT}>
      {args.node}
    </box>,
    { width: args.width, height: HEIGHT },
  )
  await drawn(setup)
  return setup
}

const mount = (node: React.ReactNode): Promise<Setup> => mountAt({ node, width: WIDTH })

const cased = (line: { spans: readonly { text: string; fg: RGBA; bg: RGBA }[] }): readonly Cell[] =>
  line.spans.flatMap((span) =>
    Array.from(span.text, (char) => ({
      char,
      fg: span.fg.toInts().join(','),
      bg: span.bg.toInts().join(','),
    })),
  )

const gridOf = (setup: Setup): readonly (readonly Cell[])[] => setup.captureSpans().lines.map(cased)

const tickRows = (frame: string): number[] =>
  frame.split('\n').flatMap((row, index) => (TICK.test(row) ? [index] : []))

const firstRows = (frame: string, count: number): string =>
  frame.split('\n').slice(0, count).join('\n')

const hover = async (setup: Setup, row: number): Promise<void> => {
  await act(async () => {
    await setup.mockMouse.moveTo(0, row)
  })
  await setup.flush()
}

describe('the transcript rail preview', () => {
  it('shows the whole message, cut to ten rows with an ellipsis', async () => {
    const setup = await mount(<Transcript model={LONG_ASKED} width={WIDTH} now={NOW} cwd={CWD} />)

    try {
      const [first] = tickRows(setup.captureCharFrame())
      expect(first).toBe(0)

      await hover(setup, first ?? 0)

      const slab = firstRows(setup.captureCharFrame(), SLAB_ROWS)
      expect(slab).toContain('sentence 1 of the message')
      expect(slab).toContain('…')
      expect(slab).not.toContain('sentence 30 of the message')
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('shows a short message whole', async () => {
    const setup = await mount(<Transcript model={RAILED} width={WIDTH} now={NOW} cwd={CWD} />)

    try {
      const [first] = tickRows(setup.captureCharFrame())
      await hover(setup, first ?? 0)

      const frame = setup.captureCharFrame()
      expect(frame).toContain(FIRST_ASK)
      expect(frame).not.toContain('…')
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('paints the slab opaque over the operator block it covers', async () => {
    const setup = await mountAt({
      node: <Transcript model={PLAN_ASKED} width={WIDE} now={NOW} cwd={CWD} />,
      width: WIDE,
    })

    try {
      const [first] = tickRows(setup.captureCharFrame())
      await hover(setup, first ?? 0)

      const grid = gridOf(setup)
      const rows = grid.flatMap((row, index) =>
        row.some((cell) => cell.bg === PANEL_BG) ? [index] : [],
      )
      const columns = grid.flatMap((row) =>
        row.flatMap((cell, index) => (cell.bg === PANEL_BG ? [index] : [])),
      )
      const left = Math.min(...columns)
      const right = Math.max(...columns)
      const top = Math.min(...rows)
      const bottom = Math.max(...rows)

      expect(grid[top]?.[left]?.char).toBe(HEAD)
      expect(grid[bottom]?.[left]?.char).toBe(TAIL)

      const holes: string[] = []
      for (let row = top; row <= bottom; row += 1) {
        for (let col = left; col <= right; col += 1) {
          if (grid[row]?.[col]?.bg !== PANEL_BG) holes.push(`${row},${col}`)
        }
      }
      expect(holes).toEqual([])

      const leaked: string[] = []
      for (let row = top; row <= bottom; row += 1) {
        for (let col = left + 1; col <= right; col += 1) {
          if (grid[row]?.[col]?.fg === OPERATOR_FG) leaked.push(`${row},${col}`)
        }
      }
      expect(leaked).toEqual([])

      const bars = [left - 1, left].filter((col) => grid[top + 1]?.[col]?.char === RAIL)
      expect(bars).toHaveLength(1)
    } finally {
      await teardown(setup)
    }
  }, 60_000)
})
