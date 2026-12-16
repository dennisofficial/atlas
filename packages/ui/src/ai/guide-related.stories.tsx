import type { Meta, StoryObj } from '@storybook/react'
import { MessagesSquare, RocketIcon, WrenchIcon } from 'lucide-react'

import { GuideRelated, GuideRelatedCard } from './guide-related'

const meta = {
  title: 'AI/Guide Related',
  component: GuideRelated,
  args: { children: null },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof GuideRelated>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => (
    <GuideRelated title="Next steps">
      <GuideRelatedCard
        href="/sdk/tools"
        title="Define a tool"
        description="Give the model a typed function it may call."
        icon={WrenchIcon}
      />
      <GuideRelatedCard
        href="/cloud/projects"
        title="Create a project"
        description="Point Atlas at a repository and start a session."
        icon={RocketIcon}
      />
      <GuideRelatedCard
        href="/sdk/streaming"
        title="Stream events"
        description="Follow each step as the agent works."
        icon={MessagesSquare}
      />
    </GuideRelated>
  ),
}
