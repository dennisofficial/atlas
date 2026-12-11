import type { Meta, StoryObj } from '@storybook/react'

import { EBrand } from '#components/brand-mark'

import { ESubagentRowStatus, SubagentRow } from './subagent-row'

const meta = {
  title: 'AI/SubagentRow',
  component: SubagentRow,
  args: {
    title: 'Move all ubuntu-latest jobs to runbox',
    status: ESubagentRowStatus.Done,
    agentType: 'builder',
    elapsed: '17m 6s',
    model: { brand: EBrand.Anthropic, label: 'Opus 5.5' },
    files: { count: 11, added: 58, removed: 60 },
    detail: {
      text: 'Moved 27 jobs in 11 workflow files to the runbox runner and opened PR #3612.',
      error: false,
      live: false,
    },
    onOpen: () => undefined,
  },
  decorators: [
    (Story) => (
      <div className="w-[54rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SubagentRow>

export default meta

type Story = StoryObj<typeof meta>

export const Done: Story = {}

export const Running: Story = {
  args: {
    title: 'Inventory Atlas client UI features',
    status: ESubagentRowStatus.Running,
    agentType: 'explore',
    elapsed: '4m 12s',
    model: { brand: EBrand.Anthropic, label: 'Haiku 5.5' },
    files: undefined,
    detail: {
      text: 'Reading apps/web/src/features/shell/search-palette.tsx',
      error: false,
      live: true,
    },
  },
}

export const Failed: Story = {
  args: {
    title: 'Fix the flaky diff worker spec',
    status: ESubagentRowStatus.Failed,
    agentType: 'builder',
    elapsed: '2m 3s',
    model: { brand: EBrand.Gemini, label: 'Gemini 3.5 Pro' },
    files: undefined,
    detail: { text: 'Typecheck failed in apps/web after 3 attempts', error: true, live: false },
  },
}

export const Stopped: Story = {
  args: {
    title: 'Prototype the settings layout',
    status: ESubagentRowStatus.Stopped,
    agentType: 'build',
    elapsed: '38s',
    files: undefined,
    detail: undefined,
  },
}

export const NoModel: Story = {
  args: { model: undefined, files: undefined, detail: undefined },
}

export const NoOpen: Story = {
  args: { onOpen: undefined },
}

export const NarrowWidth: Story = {
  decorators: [
    (Story) => (
      <div className="w-[22rem] max-w-full">
        <Story />
      </div>
    ),
  ],
}
