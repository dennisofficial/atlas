import type { Meta, StoryObj } from '@storybook/react'

import { EShellRowTone, ShellRow } from './shell-row'

const meta = {
  title: 'AI/ShellRow',
  component: ShellRow,
  args: {
    title: 'bun run test --watch',
    tone: EShellRowTone.Running,
    elapsed: '2m 14s',
    detail: '31 suites green so far',
  },
  decorators: [
    (Story) => (
      <div className="w-[54rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ShellRow>

export default meta

type Story = StoryObj<typeof meta>

export const Running: Story = {}

export const Done: Story = {
  args: {
    title: 'bun run build',
    tone: EShellRowTone.Done,
    elapsed: '41s',
    detail: undefined,
  },
}

export const Failed: Story = {
  args: {
    title: 'bun run lint',
    tone: EShellRowTone.Failed,
    elapsed: '6s',
    detail: 'exited with code 1',
  },
}
