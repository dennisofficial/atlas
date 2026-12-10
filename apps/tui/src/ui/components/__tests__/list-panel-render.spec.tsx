import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'

import { teardown } from '../../markdown/__tests__/harness'
import { ListPanel, type ListPanelRow } from '../list-panel'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const WIDTH = 60

const HEIGHT = 20

const DETAIL_CELLS = 39

async function rowLine(row: ListPanelRow): Promise<string> {
  const setup = await testRender(
    <ListPanel
      title="Panel"
      rows={[row]}
      index={0}
      width={WIDTH}
      empty="nothing"
      onPick={() => undefined}
    />,
    { width: WIDTH, height: HEIGHT },
  )
  try {
    await setup.flush()
    const line = setup
      .captureCharFrame()
      .split('\n')
      .find((candidate) => candidate.includes(row.label))
    expect(line).toBeDefined()
    return line ?? ''
  } finally {
    await teardown(setup)
  }
}

const detailAfter = (args: { line: string; label: string }): string =>
  args.line
    .slice(args.line.indexOf(args.label) + args.label.length)
    .trim()
    .replace(/│$/, '')
    .trim()

describe('a list panel row detail', () => {
  it('shows a detail that fits its cells as it is', async () => {
    const detail = 'd'.repeat(DETAIL_CELLS)
    const line = await rowLine({ key: 'a', label: 'Q', detail })

    expect(detailAfter({ line, label: 'Q' })).toBe(detail)
  }, 30_000)

  it('cuts a longer detail so the ellipsis lands on the last cell', async () => {
    const line = await rowLine({ key: 'a', label: 'Q', detail: 'd'.repeat(DETAIL_CELLS + 1) })

    expect(detailAfter({ line, label: 'Q' })).toBe(`${'d'.repeat(DETAIL_CELLS - 1)}…`)
  }, 30_000)

  it('counts a character outside the basic plane as one cell', async () => {
    const line = await rowLine({ key: 'a', label: 'Q', detail: '𝐚'.repeat(DETAIL_CELLS + 1) })

    expect(detailAfter({ line, label: 'Q' })).toBe(`${'𝐚'.repeat(DETAIL_CELLS - 1)}…`)
  }, 30_000)

  it('shows only the ellipsis when the label leaves one cell', async () => {
    const label = 'L'.repeat(DETAIL_CELLS)
    const line = await rowLine({ key: 'a', label, detail: 'detail' })

    expect(detailAfter({ line, label })).toBe('…')
  }, 30_000)
})
