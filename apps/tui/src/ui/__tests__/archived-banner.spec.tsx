import { parseColor } from '@opentui/core'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act } from 'react'

import { ArchivedBanner } from '../components/archived-banner'
import { teardown } from '../markdown/__tests__/harness'
import { theme } from '../theme'

const WIDTH = 60

const HEIGHT = 6

const MESSAGE = 'This session is archived.'

const ACTION = 'Unarchive'

const noop = (): void => undefined

type Colour = { equals: (other: unknown) => boolean }
type Painted = { text: string; fg: Colour; bg: Colour }

type Spans = { lines: ({ spans: Painted[] } | undefined)[] }

const paintedAt = (spans: Spans, row: number, cell: number): Painted | undefined => {
  let column = 0
  for (const span of spans.lines[row]?.spans ?? []) {
    const width = [...span.text].length
    if (cell < column + width) return span
    column += width
  }
  return undefined
}

const mount = async (node: React.ReactNode): Promise<Awaited<ReturnType<typeof testRender>>> =>
  testRender(
    <box flexDirection="column" width={WIDTH} height={HEIGHT}>
      {node}
    </box>,
    { width: WIDTH, height: HEIGHT },
  )

const spotOf = (setup: Awaited<ReturnType<typeof testRender>>): { row: number; column: number } => {
  const rows = setup.captureCharFrame().split('\n')
  const row = rows.findIndex((line) => line.includes(ACTION))
  return { row, column: (rows[row] ?? '').indexOf(ACTION) }
}

describe('the archived banner', () => {
  it('states that the session is archived and offers the action', async () => {
    const setup = await mount(<ArchivedBanner width={WIDTH} busy={false} onUnarchive={noop} />)

    try {
      await setup.flush()
      const frame = setup.captureCharFrame()

      expect(frame).toContain(MESSAGE)
      expect(frame).toContain(ACTION)
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('unarchives the session when the action is pressed', async () => {
    const presses: string[] = []
    const setup = await mount(
      <ArchivedBanner width={WIDTH} busy={false} onUnarchive={() => presses.push(ACTION)} />,
    )

    try {
      await setup.flush()
      const { row, column } = spotOf(setup)

      expect(row).toBeGreaterThanOrEqual(0)

      await act(async () => {
        await setup.mockMouse.click(column, row)
      })
      await setup.flush()

      expect(presses).toEqual([ACTION])
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('washes the action with the hover background while the pointer is over it', async () => {
    const setup = await mount(<ArchivedBanner width={WIDTH} busy={false} onUnarchive={noop} />)

    try {
      await setup.flush()
      const { row, column } = spotOf(setup)

      expect(row).toBeGreaterThanOrEqual(0)

      const before = setup.captureSpans() as unknown as Spans
      expect(paintedAt(before, row, column)?.bg.equals(parseColor(theme.hoverBg))).toBe(false)

      await act(async () => {
        await setup.mockMouse.moveTo(column, row)
      })
      await setup.flush()

      const lit = setup.captureSpans() as unknown as Spans
      expect(paintedAt(lit, row, column)?.bg.equals(parseColor(theme.hoverBg))).toBe(true)
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('ignores a press and stays unlit while the unarchive is in flight', async () => {
    const presses: string[] = []
    const setup = await mount(
      <ArchivedBanner width={WIDTH} busy onUnarchive={() => presses.push(ACTION)} />,
    )

    try {
      await setup.flush()
      const { row, column } = spotOf(setup)

      expect(row).toBeGreaterThanOrEqual(0)

      await act(async () => {
        await setup.mockMouse.click(column, row)
        await setup.mockMouse.moveTo(column, row)
      })
      await setup.flush()

      const spans = setup.captureSpans() as unknown as Spans
      expect(paintedAt(spans, row, column)?.bg.equals(parseColor(theme.hoverBg))).toBe(false)
      expect(presses).toEqual([])
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
