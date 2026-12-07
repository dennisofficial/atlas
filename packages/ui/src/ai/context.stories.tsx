import type { Meta, StoryObj } from '@storybook/react'

import { Context, EContextRingTone } from './context'

const meta = {
  title: 'AI/Context',
  component: Context,
  args: {
    used: 52_400,
    limit: 200_000,
    tone: EContextRingTone.Neutral,
    caption: '52k of 200k, yellow from 140k',
  },
  argTypes: {
    used: { control: { type: 'range', min: 0, max: 1_000_000, step: 1000 } },
    tone: { control: 'select', options: Object.values(EContextRingTone) },
  },
  parameters: { layout: 'centered' },
} satisfies Meta<typeof Context>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithBreakdown: Story = {
  args: {
    used: 148_000,
    tone: EContextRingTone.Warning,
    caption: '148k of 200k, red from 180k',
    breakdown: [
      { label: 'System prompt', tokens: 6_200 },
      { label: 'Skills', tokens: 3_100 },
      { label: 'Memory', tokens: 900 },
      { label: 'Instructions', tokens: 4_200 },
      { label: 'Tools', tokens: 14_800 },
      { label: 'MCP: posthog', tokens: 5_600 },
      { label: 'Tool results', tokens: 21_800 },
      { label: 'Conversation', tokens: 91_400 },
    ],
  },
}

export const WarningByTokens: Story = {
  args: {
    used: 236_000,
    limit: 1_000_000,
    tone: EContextRingTone.Warning,
    caption: '236k of 1M, red from 400k',
  },
}

export const DangerByTokens: Story = {
  args: {
    used: 412_000,
    limit: 1_000_000,
    tone: EContextRingTone.Danger,
    caption: '412k of 1M, red from 400k',
  },
}

export const NearlyFull: Story = {
  args: { used: 189_000, tone: EContextRingTone.Danger, caption: '189k of 200k, red from 180k' },
}

export const NotMeasured: Story = {
  args: { used: null, tone: EContextRingTone.Unknown, caption: null },
}
