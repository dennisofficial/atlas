import type { Meta, StoryObj } from '@storybook/react'

import { GuideCode, GuideCodeGroup, GuidePackageInstall } from './guide-code'

const agent = `import { createAgent } from '@byatlas/agent-sdk'
import { anthropic } from '@ai-sdk/anthropic'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
})

const result = await agent.send('What does git status show?')
console.log(result.text)`

const meta = {
  title: 'AI/Guide Code',
  component: GuideCode,
  args: {
    code: agent,
    language: 'ts',
    title: 'agent.ts',
  },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof GuideCode>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithoutTitle: Story = {
  args: { title: undefined, code: 'bun agent.ts', language: 'bash' },
}

export const PackageInstall: Story = {
  render: () => <GuidePackageInstall packages={['@byatlas/agent-sdk', 'ai@7']} />,
}

export const CodeGroup: Story = {
  render: () => (
    <GuideCodeGroup
      items={[
        { label: 'TypeScript', code: agent, language: 'ts', title: 'agent.ts' },
        { label: 'Shell', code: 'bun agent.ts', language: 'bash', title: 'Terminal' },
      ]}
    />
  ),
}
