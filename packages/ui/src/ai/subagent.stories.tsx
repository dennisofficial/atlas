import type { Meta, StoryObj } from '@storybook/react'

import { generateToolCalls } from './agents-panel.fixtures'
import { EToolKind, EToolState, Subagent } from './subagent'

const meta = {
  title: 'AI/Subagent',
  component: Subagent,
  args: {
    name: 'research',
    elapsed: '48s',
    files: { count: 7, added: 484, removed: 328 },
    defaultOpen: true,
    model: 'claude-sonnet',
    tools: ['bash', 'read'],
    prompt: 'Find out why image optimization reruns on every deploy.',
    calls: [
      { label: 'grep -rn cacheKey scripts', output: 'scripts/optimize-images.ts:14' },
      {
        label: 'scripts/optimize-images.ts',
        kind: EToolKind.Read,
        output: 'const cacheKey = commitSha;',
      },
    ],
    result: 'The cache is keyed on the commit SHA.',
  },
  decorators: [
    (Story) => (
      <div className="w-[34rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Subagent>

export default meta

type Story = StoryObj<typeof meta>

export const Done: Story = {}

export const Running: Story = {
  args: {
    running: true,
    elapsed: undefined,
    result: undefined,
    calls: [
      { label: 'grep -rn cacheKey scripts', output: 'scripts/optimize-images.ts:14' },
      { label: 'sed -n 13,15p scripts/optimize-images.ts', state: EToolState.Running },
    ],
  },
}

export const Minimal: Story = {
  args: { model: undefined, tools: [], prompt: undefined, calls: [] },
}

export const ManyCalls: Story = {
  args: {
    calls: generateToolCalls({ count: 300, running: false }),
    maxVisibleCalls: 5,
    onShowAllCalls: () => undefined,
  },
}
