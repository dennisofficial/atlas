import type { Meta, StoryObj } from '@storybook/react'

import { EReadAloudState, ReadAloudAction } from './read-aloud-action'

const meta = {
  title: 'AI/Read aloud action',
  component: ReadAloudAction,
  args: { state: EReadAloudState.Idle, onToggle: () => {} },
  argTypes: {
    state: { control: 'select', options: Object.values(EReadAloudState) },
  },
} satisfies Meta<typeof ReadAloudAction>

export default meta

type Story = StoryObj<typeof meta>

export const Idle: Story = {}

export const Loading: Story = { args: { state: EReadAloudState.Loading } }

export const Playing: Story = { args: { state: EReadAloudState.Playing } }

export const Paused: Story = { args: { state: EReadAloudState.Paused } }
