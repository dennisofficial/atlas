import type { Meta, StoryObj } from '@storybook/react'

import { EBrand } from '#components/brand-mark'

import { EShellRowTone, ShellRow } from './shell-row'
import { ESubagentRowStatus, SubagentRow } from './subagent-row'
import { SubagentGroup } from './subagent-group'

const MARKS = [
  { key: 'a', brand: EBrand.Anthropic, monogram: 'O', running: false },
  { key: 'b', brand: EBrand.OpenAI, monogram: 'G', running: false },
  { key: 'c', brand: EBrand.Anthropic, monogram: 'H', running: false },
  { key: 'd', brand: EBrand.Gemini, monogram: 'G', running: false },
]

const rows = (
  <>
    <SubagentRow
      title="Move all ubuntu-latest jobs to runbox"
      status={ESubagentRowStatus.Done}
      model={{ brand: EBrand.Anthropic, label: 'Opus 5.5' }}
      agentType="builder"
      elapsed="17m 6s"
      files={{ count: 11, added: 58, removed: 60 }}
      detail={{
        text: 'Moved 27 jobs in 11 workflow files to the runbox runner and opened PR #3612.',
        error: false,
        live: false,
      }}
      onOpen={() => undefined}
    />
    <SubagentRow
      title="Research T3 Code and T3 Chat UI and features"
      status={ESubagentRowStatus.Done}
      model={{ brand: EBrand.OpenAI, label: 'GPT-5.5' }}
      agentType="researcher"
      elapsed="9m 40s"
      detail={{
        text: 'T3 Code is a control plane over existing agent harnesses; praise centres on inbox-style thread management.',
        error: false,
        live: false,
      }}
      onOpen={() => undefined}
    />
    <SubagentRow
      title="Inventory Atlas client UI features"
      status={ESubagentRowStatus.Stopped}
      model={{ brand: EBrand.Anthropic, label: 'Haiku 5.5' }}
      agentType="explore"
      elapsed="4m 12s"
      detail={{
        text: 'Reading apps/web/src/features/shell/search-palette.tsx',
        error: false,
        live: false,
      }}
      onOpen={() => undefined}
    />
    <SubagentRow
      title="Fix the flaky diff worker spec"
      status={ESubagentRowStatus.Failed}
      model={{ brand: EBrand.Gemini, label: 'Gemini 3.5 Pro' }}
      agentType="builder"
      elapsed="2m 3s"
      detail={{ text: 'Typecheck failed in apps/web after 3 attempts', error: true, live: false }}
      onOpen={() => undefined}
    />
  </>
)

const meta = {
  title: 'AI/SubagentGroup',
  component: SubagentGroup,
  args: {
    title: '4 sub-agents',
    counts: '2 done, 1 stopped, 1 failed',
    span: '17m 6s',
    running: false,
    marks: MARKS,
    children: null,
  },
  decorators: [
    (Story) => (
      <div className="w-[54rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SubagentGroup>

export default meta

type Story = StoryObj<typeof meta>

export const Expanded: Story = { render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup> }

export const Collapsed: Story = {
  args: { defaultOpen: false },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}

export const Running: Story = {
  args: {
    counts: '1 running, 2 done, 1 failed',
    running: true,
    marks: MARKS.map((mark, index) => ({ ...mark, running: index === 0 })),
  },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}

export const OneRunning: Story = {
  args: {
    title: 'Land held fleet endings at release',
    counts: '1 running',
    span: '4m 40s',
    running: true,
    marks: [{ key: 'a', brand: EBrand.Anthropic, monogram: 'O', running: true }],
  },
  render: (args) => (
    <SubagentGroup {...args}>
      <SubagentRow
        title="Land held fleet endings at release"
        status={ESubagentRowStatus.Running}
        model={{ brand: EBrand.Anthropic, label: 'Opus 5.5' }}
        agentType="builder"
        elapsed="4m 40s"
        detail={{ text: 'Running bun test in apps/web', error: false, live: true }}
        onOpen={() => undefined}
      />
    </SubagentGroup>
  ),
}

export const OneDone: Story = {
  args: {
    title: 'Diagnose 11 done cards docked',
    counts: '1 done',
    span: '4m 18s',
    running: false,
    marks: [{ key: 'a', brand: EBrand.Anthropic, monogram: 'O', running: false }],
  },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}

export const AllFailed: Story = {
  args: {
    title: 'Fix the flaky diff worker spec',
    counts: '1 failed',
    span: '2m 3s',
    running: false,
    failed: true,
    marks: [{ key: 'd', brand: EBrand.Gemini, monogram: 'G', running: false }],
  },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}

export const AllStopped: Story = {
  args: {
    title: '2 sub-agents',
    counts: '2 stopped',
    span: '1h 20m',
    running: false,
    stopped: true,
    marks: MARKS.slice(0, 2),
  },
  render: (args) => (
    <SubagentGroup {...args}>
      <SubagentRow
        title="Give each backup rule one owner"
        status={ESubagentRowStatus.Stopped}
        model={{ brand: EBrand.Anthropic, label: 'Opus 5.5' }}
        agentType="builder"
        elapsed="1h 5m"
        files={{ count: 93, added: 9165, removed: 8602 }}
        onOpen={() => undefined}
      />
      <SubagentRow
        title="Test backups on a real node"
        status={ESubagentRowStatus.Stopped}
        model={{ brand: EBrand.OpenAI, label: 'GPT-5.5' }}
        agentType="builder"
        elapsed="1h 20m"
        files={{ count: 9, added: 302, removed: 41 }}
        onOpen={() => undefined}
      />
    </SubagentGroup>
  ),
}

export const AgentsAndShell: Story = {
  args: {
    title: '2 sub-agents, 1 shell',
    counts: '2 running, 1 done',
    span: '6m 2s',
    running: true,
    marks: [
      { key: 'a', brand: EBrand.Anthropic, monogram: 'O', running: true },
      { key: 'b', brand: EBrand.OpenAI, monogram: 'G', running: false },
      { key: 's', monogram: '$', running: true, terminal: true },
    ],
  },
  render: (args) => (
    <SubagentGroup {...args}>
      <SubagentRow
        title="Build one card for background work"
        status={ESubagentRowStatus.Running}
        model={{ brand: EBrand.Anthropic, label: 'Opus 5.5' }}
        agentType="builder"
        elapsed="6m 2s"
        detail={{ text: 'Editing packages/ui/src/ai/subagent-group.tsx', error: false, live: true }}
        onOpen={() => undefined}
      />
      <SubagentRow
        title="Map sub-agent card rendering"
        status={ESubagentRowStatus.Done}
        model={{ brand: EBrand.OpenAI, label: 'GPT-5.5' }}
        agentType="explore"
        elapsed="1m 12s"
        detail={{
          text: 'The single-row choice is made in three run-splitters.',
          error: false,
          live: false,
        }}
        onOpen={() => undefined}
      />
      <ShellRow
        title="Run full local CI"
        tone={EShellRowTone.Running}
        elapsed="5m 30s"
        detail="bun run ci:local"
      />
    </SubagentGroup>
  ),
}

const MANY_MARKS = Array.from({ length: 9 }, (_, index) => ({
  key: `mark-${index}`,
  monogram: 'abcdefghi'.charAt(index).toUpperCase(),
  running: index === 0,
}))

export const Capped: Story = {
  args: {
    title: '9 sub-agents',
    counts: '1 running, 8 done',
    running: true,
    marks: MANY_MARKS,
  },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}

export const NarrowWidth: Story = {
  args: {
    title: '4 sub-agents',
    counts: '2 running, 2 done',
    span: '3m 17s',
    running: true,
    marks: MARKS.map((mark, index) => ({ ...mark, running: index < 2 })),
  },
  decorators: [
    (Story) => (
      <div className="w-[21rem] max-w-full">
        <Story />
      </div>
    ),
  ],
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}
