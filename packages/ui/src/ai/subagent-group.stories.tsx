import type { Meta, StoryObj } from '@storybook/react'

import { EBrand } from '#components/brand-mark'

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
    defaultOpen: true,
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
    defaultOpen: undefined,
    marks: MARKS.map((mark, index) => ({ ...mark, running: index === 0 })),
  },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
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
    defaultOpen: undefined,
  },
  render: (args) => <SubagentGroup {...args}>{rows}</SubagentGroup>,
}

export const NarrowWidth: Story = {
  args: {
    title: '4 sub-agents',
    counts: '2 running, 2 done',
    span: '3m 17s',
    running: true,
    defaultOpen: undefined,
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
