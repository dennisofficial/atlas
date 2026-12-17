import type { Meta, StoryObj } from '@storybook/react'

import { BrowserCard, EBrowserActionState } from './browser-card'

const meta = {
  title: 'AI/Browser Card',
  component: BrowserCard,
  args: {
    title: 'dashboard.stripe.com',
    open: true,
    actions: [
      { id: 'call-1', label: 'Clicked', state: EBrowserActionState.Done },
      { id: 'call-2', label: 'Typed', state: EBrowserActionState.Done },
      { id: 'call-3', label: 'Pressed a key', state: EBrowserActionState.Running },
    ],
  },
  decorators: [
    (Story) => (
      <div className="w-[40rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BrowserCard>

export default meta

type Story = StoryObj<typeof meta>

export const Running: Story = {}

export const Collapsed: Story = {
  args: { open: false },
}

export const Failed: Story = {
  args: {
    open: true,
    actions: [
      { id: 'call-1', label: 'Clicked', state: EBrowserActionState.Done },
      { id: 'call-2', label: 'Typed', state: EBrowserActionState.Failed },
    ],
  },
}

export const WithoutHost: Story = {
  args: {
    title: 'Browser',
    open: false,
    actions: [{ id: 'call-1', label: 'Listed the open tabs', state: EBrowserActionState.Done }],
  },
}
