import type { Meta, StoryObj } from '@storybook/react'

import { GuideSteps } from './guide-steps'

const meta = {
  title: 'AI/Guide Steps',
  component: GuideSteps,
  args: { children: null },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof GuideSteps>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => (
    <GuideSteps>
      <h3>Connect GitHub</h3>
      <p>Sign in with an invited account, then connect your GitHub account in Settings.</p>
      <h3>Create a project</h3>
      <p>Choose the repository Atlas works in. Every session in the project starts from it.</p>
      <h3>Send a task</h3>
      <p>
        Describe the change you want. Atlas works in its own sandbox and leaves your files alone.
      </p>
    </GuideSteps>
  ),
}
