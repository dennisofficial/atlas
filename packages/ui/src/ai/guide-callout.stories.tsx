import type { Meta, StoryObj } from '@storybook/react'

import { EGuideCallout, GuideCallout } from './guide-callout'

const meta = {
  title: 'AI/Guide Callout',
  component: GuideCallout,
  args: {
    type: EGuideCallout.Info,
    children: 'You need a model provider key, not an Atlas Cloud account.',
  },
  argTypes: {
    type: { control: 'select', options: Object.values(EGuideCallout) },
  },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof GuideCallout>

export default meta

type Story = StoryObj<typeof meta>

export const Info: Story = {}

export const Warning: Story = {
  args: {
    type: EGuideCallout.Warning,
    title: 'Rotate the key',
    children: 'A key pasted into a commit is public. Rotate it before you push.',
  },
}

export const Tip: Story = {
  args: {
    type: EGuideCallout.Tip,
    children: 'Run the agent with Bun. It needs no build step.',
  },
}
