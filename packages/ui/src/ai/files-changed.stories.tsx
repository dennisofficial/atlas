import type { Meta, StoryObj } from '@storybook/react'

import { FilesChangedSummary } from './files-changed'

const meta = {
  title: 'AI/Files Changed',
  component: FilesChangedSummary,
  args: { count: 7, added: 484, removed: 328 },
} satisfies Meta<typeof FilesChangedSummary>

export default meta

type Story = StoryObj<typeof meta>

export const Many: Story = {}

export const SingleFile: Story = { args: { count: 1, added: 12, removed: 0 } }
