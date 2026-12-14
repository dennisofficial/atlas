import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'

import { WorkedDivider } from './worked-divider'

const meta = {
  title: 'AI/Worked Divider',
  component: WorkedDivider,
  args: {
    label: 'Worked for 2m 50s',
    files: { count: 10, added: 184, removed: 37 },
    open: false,
    onToggle: () => undefined,
  },
  decorators: [
    (Story) => (
      <div className="w-[40rem] max-w-full">
        <Story />
      </div>
    ),
  ],
  render: (args) => {
    const [open, setOpen] = useState(args.open)
    return <WorkedDivider {...args} open={open} onToggle={() => setOpen((value) => !value)} />
  },
} satisfies Meta<typeof WorkedDivider>

export default meta

type Story = StoryObj<typeof meta>

export const Closed: Story = {}

export const Open: Story = { args: { open: true } }

export const WithoutFiles: Story = { args: { files: undefined } }

export const SingleFile: Story = { args: { files: { count: 1, added: 12, removed: 0 } } }

export const Stopped: Story = { args: { label: 'You stopped after 40s' } }

export const Continued: Story = { args: { label: 'Continued for 1m 12s' } }
