import type { Meta, StoryObj } from '@storybook/react'

import { SpeechPlayer } from './speech-player'

const RATES = [1, 1.25, 1.5, 1.75, 2] as const

const meta = {
  title: 'AI/Speech player',
  component: SpeechPlayer,
  args: {
    playing: true,
    loading: false,
    positionMs: 42_000,
    totalMs: 96_000,
    ticks: [0.18, 0.36, 0.62, 0.81],
    rate: 1.5,
    rates: [...RATES],
    title: 'Preview tunnel fix',
    onToggle: () => {},
    onBack: () => {},
    onForward: () => {},
    onSeekFraction: () => {},
    onRateChange: () => {},
    onClose: () => {},
  },
} satisfies Meta<typeof SpeechPlayer>

export default meta

type Story = StoryObj<typeof meta>

export const Dock: Story = {
  decorators: [
    (Story) => (
      <div className="@container w-[36rem]">
        <Story />
      </div>
    ),
  ],
}

export const Pill: Story = {
  decorators: [
    (Story) => (
      <div className="@container w-[20rem]">
        <Story />
      </div>
    ),
  ],
}

export const Loading: Story = {
  args: { loading: true, playing: false },
  decorators: [
    (Story) => (
      <div className="@container w-[36rem]">
        <Story />
      </div>
    ),
  ],
}
