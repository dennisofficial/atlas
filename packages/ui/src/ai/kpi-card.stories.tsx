import type { Meta, StoryObj } from '@storybook/react'

import { KpiCard, KpiCardPlaceholder, type KpiCardItem } from './kpi-card'

const ciTime: KpiCardItem = {
  label: 'CI time on a PR',
  value: '6.7',
  suffix: ' min',
  change: '↓ 0.4 better',
  isGood: true,
  target: 'target ≤ 5',
  trend: [0.9, 1, 0.7, 0.75, 0.4, 0.3, 0],
  summary: 'CI time on a PR: 6.7 min, down 0.4, better, target at most 5 min',
}

const flaky: KpiCardItem = {
  label: 'Flaky test runs',
  value: '3.5',
  suffix: '%',
  change: '↑ 1.5 worse',
  isGood: false,
  target: null,
  trend: [0, 0.2, 0.1, 1],
  summary: 'Flaky test runs: 3.5%, up 1.5, worse',
}

const open: KpiCardItem = {
  label: 'Open security findings',
  value: '12',
  suffix: '',
  change: '→ no change',
  isGood: null,
  target: 'target ≤ 0',
  trend: [0.5, 0.5, 0.5],
  summary: 'Open security findings: 12, no change, target at most 0',
}

const first: KpiCardItem = {
  label: 'Monthly active repositories',
  value: '48',
  suffix: '',
  change: 'first reading',
  isGood: null,
  target: 'target ≥ 100',
  trend: [],
  summary: 'Monthly active repositories: 48, first reading, target at least 100',
}

const large: KpiCardItem = {
  label: 'Median time from a push to the first useful review comment on a pull request',
  value: '999,999.25',
  suffix: ' tokens',
  change: '↓ 12,345.6 worse',
  isGood: false,
  target: 'target ≥ 1.23M',
  trend: [1, 0.6, 0.2, 0],
  summary: 'Median time to first review: 999,999.25 tokens, down 12,345.6, worse',
}

const negative: KpiCardItem = {
  label: 'Bundle size change',
  value: '-0.00421',
  suffix: ' MB',
  change: '↓ 0.5 better',
  isGood: true,
  target: null,
  trend: [1, 0],
  summary: 'Bundle size change: -0.00421 MB, down 0.5, better',
}

const meta = {
  title: 'AI/KpiCard',
  component: KpiCard,
} satisfies Meta<typeof KpiCard>

export default meta

type Story = StoryObj<typeof meta>

export const One: Story = { args: { kpis: [ciTime] } }

export const Three: Story = { args: { kpis: [ciTime, flaky, open] } }

export const FirstReading: Story = { args: { kpis: [first] } }

export const LongAndLarge: Story = { args: { kpis: [large, negative] } }

export const Streaming: Story = {
  args: { kpis: [ciTime, flaky, open] },
  render: (args) => (
    <div className="flex flex-col">
      <KpiCardPlaceholder count={args.kpis.length} />
      <KpiCard {...args} />
    </div>
  ),
}

export const InABubble: Story = {
  args: { kpis: [ciTime, flaky] },
  render: (args) => (
    <div className="w-fit max-w-full rounded-xl bg-muted px-3">
      <p className="text-sm text-foreground">Numbers:</p>
      <KpiCard {...args} />
    </div>
  ),
}

export const Rows: Story = {
  args: {
    variant: 'rows',
    kpis: [
      { ...ciTime, delta: '−0.4' },
      { ...flaky, delta: '+1.5' },
      { ...first, delta: 'first reading' },
    ],
  },
}

export const RowsLongAndNarrow: Story = {
  args: { variant: 'rows', kpis: [large, negative] },
  render: (args) => (
    <div className="w-80 text-foreground">
      <KpiCard {...args} />
    </div>
  ),
}

export const Widths: Story = {
  args: { kpis: [ciTime, flaky, open] },
  render: () => (
    <div className="flex flex-col gap-2 text-foreground">
      {[320, 720].map((width) => (
        <div key={width} style={{ width }}>
          <p className="text-xs text-muted-foreground">{width}px</p>
          <KpiCard kpis={[ciTime, flaky, open]} />
          <KpiCard kpis={[large, negative]} />
          <KpiCard kpis={[first]} />
          <KpiCardPlaceholder count={1} />
        </div>
      ))}
    </div>
  ),
}
