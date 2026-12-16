import type { Meta, StoryObj } from '@storybook/react'

import { GuideTypeTable } from './guide-type-table'

const meta = {
  title: 'AI/Guide Type Table',
  component: GuideTypeTable,
  args: {
    members: [
      {
        name: 'model',
        type: 'LanguageModel',
        required: true,
        description: 'The model the agent calls on every turn.',
      },
      {
        name: 'tools',
        type: 'Record<string, Tool>',
        description: 'Tools the model may call. Each tool may ask for approval.',
      },
      {
        name: 'approval',
        type: 'ApprovalPolicy',
        default: "'always'",
        description: 'When a tool call needs the operator.',
        members: [
          { name: 'always', type: 'literal', description: 'Every tool call needs approval.' },
          { name: 'never', type: 'literal', description: 'Tool calls run unattended.' },
        ],
      },
    ],
  },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof GuideTypeTable>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}
