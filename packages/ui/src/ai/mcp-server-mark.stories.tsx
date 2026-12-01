import type { Meta, StoryObj } from '@storybook/react'

import { McpServerMark } from './mcp-server-mark'

const LINEAR = {
  light: 'https://media.brand.dev/eefad989-5719-4414-b046-0b3a85d18283.png',
  dark: 'https://media.brand.dev/65c45c0a-d514-4d69-9502-7eec6ea26269.png',
}
const PAPER = { dark: 'https://media.brand.dev/28ee2571-a54e-48c6-bf37-2f97e8cba4bf.png' }

const meta = {
  title: 'AI/McpServerMark',
  component: McpServerMark,
  args: { server: 'paper' },
  decorators: [
    (Story) => (
      <div className="flex items-center gap-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof McpServerMark>

export default meta

type Story = StoryObj<typeof meta>

export const Monogram: Story = {}

export const Icon: Story = { args: { server: 'linear', icon: LINEAR } }

export const DarkOnly: Story = { args: { server: 'paper', icon: PAPER } }

export const EdgeInDark: Story = {
  args: { server: 'linear', icon: { ...LINEAR, darkEdge: true } },
}

export const EdgeInLight: Story = {
  args: { server: 'notion', icon: { dark: LINEAR.dark, lightEdge: true } },
}

export const BrokenImage: Story = {
  args: { server: 'linear', icon: { light: 'https://media.brand.dev/missing.png' } },
}

export const Servers: Story = {
  render: () => (
    <div className="flex items-center gap-4 text-sm text-muted-foreground">
      {[
        { server: 'linear', icon: LINEAR },
        { server: 'paper', icon: PAPER },
        { server: 'posthog' },
        { server: 'github' },
        { server: 'datadog' },
      ].map(({ server, icon }) => (
        <span key={server} className="flex items-center gap-1.5">
          <McpServerMark server={server} icon={icon} />
          {server}
        </span>
      ))}
    </div>
  ),
}
