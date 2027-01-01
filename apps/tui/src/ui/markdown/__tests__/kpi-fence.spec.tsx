import { testRender } from '@opentui/react/test-utils'
import { kpiViewOf, EKpiBetter } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { frameShowing } from '../../__tests__/waiting'
import { kpiRowsOf, trendBlocksOf } from '../kpi-rows'
import { MarkdownView } from '../markdown-view'
import { grammarsReady, teardown } from './harness'

await grammarsReady()

const ciTime = {
  label: 'CI time on a PR',
  unit: 'min',
  better: EKpiBetter.Lower,
  target: 5,
  points: [
    { at: '2026-12-30', value: 9 },
    { at: '2026-12-31', value: 7.1 },
    { at: '2027-01-01', value: 6.7 },
  ],
}

const flaky = {
  label: 'Flaky test runs on the main branch',
  unit: '%',
  better: EKpiBetter.Lower,
  points: [
    { at: '2026-12-31', value: 2 },
    { at: '2027-01-01', value: 3.5 },
  ],
}

const views = [kpiViewOf(ciTime), kpiViewOf(flaky)]

const widthOf = (row: ReturnType<typeof kpiRowsOf>[number]): number =>
  [row.label, row.value, row.trend, row.change, row.target].join('').length

const fenced = (body: string): string => ['```kpi', body, '```'].join('\n')

const frameOf = async (args: {
  source: string
  streaming?: boolean
  width?: number
  showing?: string
}) => {
  const width = args.width ?? 80
  const showing = args.showing
  const setup = await testRender(
    <box flexDirection="column" width={width} height={12}>
      <MarkdownView source={args.source} width={width} streaming={args.streaming === true} />
    </box>,
    { width, height: 12 },
  )
  try {
    await setup.flush()
    if (showing === undefined) return setup.captureCharFrame()
    return await frameShowing({ setup, text: showing })
  } finally {
    await teardown(setup)
  }
}

const drawnRows = (frame: string): string[] =>
  frame
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)

describe('trendBlocksOf', () => {
  it('draws the newest readings as blocks, low to high', () => {
    expect(trendBlocksOf([0, 0.5, 1])).toBe('▁▅█')
    expect(trendBlocksOf([])).toBe('')
    expect(trendBlocksOf(Array.from({ length: 30 }, () => 1))).toHaveLength(12)
  })
})

describe('kpiRowsOf', () => {
  it('lines the columns up across KPIs', () => {
    const [first, second] = kpiRowsOf({ kpis: views, width: 100 })

    expect(first?.label).toHaveLength(second?.label.length ?? 0)
    expect(first?.value).toHaveLength(second?.value.length ?? 0)
    expect(first?.trend).toHaveLength(second?.trend.length ?? 0)
    expect(first?.change.trim()).toBe('↓ 0.4 better')
    expect(first?.target.trim()).toBe('· target ≤ 5')
    expect(second?.target.trim()).toBe('')
  })

  it.each([100, 60, 44, 32])('fits in %d columns', (width) => {
    for (const row of kpiRowsOf({ kpis: views, width })) {
      expect(widthOf(row)).toBeLessThanOrEqual(width)
    }
  })

  it('gives up the target, then the trend, before the label is unreadable', () => {
    const [narrow] = kpiRowsOf({ kpis: views, width: 38 })

    expect(narrow?.target).toBe('')
    expect(narrow?.trend).toBe('')
    expect(narrow?.label.trim().length).toBeGreaterThanOrEqual(8)
    expect(narrow?.change.trim()).toBe('↓ 0.4 better')
  })

  it('cuts a long label with an ellipsis', () => {
    const rows = kpiRowsOf({ kpis: views, width: 50 })

    expect(rows[1]?.label).toContain('…')
  })
})

describe('a kpi fence in the TUI', () => {
  it('draws one line for each KPI in place of the code', async () => {
    const rows = drawnRows(await frameOf({ source: fenced(JSON.stringify([ciTime, flaky])) }))

    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('CI time on a PR')
    expect(rows[0]).toContain('6.7 min')
    expect(rows[0]).toContain('↓ 0.4 better')
    expect(rows[0]).toContain('█')
    expect(rows[1]).toContain('3.5%')
    expect(rows[1]).toContain('↑ 1.5 worse')
  }, 30_000)

  it('holds one quiet line for each KPI while the fence is open', async () => {
    const source = `\`\`\`kpi\n[${JSON.stringify(ciTime)}, {"label": "Flaky`
    const frame = await frameOf({ source, streaming: true })

    expect(drawnRows(frame)).toHaveLength(2)
    expect(frame).not.toContain('CI time')
  }, 30_000)

  it('holds a line before the first line of the body is whole', async () => {
    const rows = drawnRows(await frameOf({ source: '```kpi\n{"lab', streaming: true }))

    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain('▁')
  }, 30_000)

  it('shows an unreadable body as an ordinary code block', async () => {
    const body = '{"label": "x"}'
    const frame = await frameOf({ source: fenced(body), showing: body })

    expect(frame).toContain('kpi')
    expect(frame).toContain(body)
  }, 30_000)

  it.each([
    ['a quote', '> ```kpi\n> [1,\n> ```\n'],
    ['a list item', '- item\n\n  ```kpi\n  [1,\n  ```\n'],
  ])(
    'shows a closed unreadable fence inside %s as code while the message streams',
    async (_name, source) => {
      const frame = await frameOf({ source, streaming: true, showing: '[1,' })

      expect(frame).not.toContain('▁')
    },
    30_000,
  )

  it.each([
    ['a quote', '> ```kpi\n> [1,'],
    ['a list item', '- item\n\n  ```kpi\n  [1,'],
  ])(
    'holds an open fence inside %s while the message streams',
    async (_name, source) => {
      const frame = await frameOf({ source, streaming: true })

      expect(frame).toContain('▁')
      expect(frame).not.toContain('[1,')
    },
    30_000,
  )
})
