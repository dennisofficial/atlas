import type { Meta, StoryObj } from '@storybook/react'

import { RunCollapse } from './run-collapse'

const meta = {
  title: 'AI/Run Collapse',
  component: RunCollapse,
  args: {
    onCollapse: () => undefined,
  },
  decorators: [
    (Story) => (
      <div className="w-[40rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RunCollapse>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}
