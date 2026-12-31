import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'

import { MODELS } from '../fixtures/agent'
import { Context, EContextRingTone } from './context'
import { EEffort, ModelSelector } from './model-selector'
import { PromptControls } from './prompt-controls'

const meta = {
  title: 'AI/Prompt Controls',
  component: PromptControls,
  args: { label: 'Model and context' },
  decorators: [
    (Story) => (
      <div className="w-[40rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PromptControls>

export default meta

type Story = StoryObj<typeof meta>

function ModelAndContext({ label }: { label: string }) {
  const [model, setModel] = useState('claude-sonnet')
  const [effort, setEffort] = useState(EEffort.Medium)
  return (
    <PromptControls label={label}>
      <ModelSelector
        models={MODELS}
        value={model}
        onValueChange={setModel}
        effort={effort}
        onEffortChange={setEffort}
      />
      <span aria-hidden className="flex-1" />
      <Context used={412_000} limit={1_000_000} tone={EContextRingTone.Warning} />
    </PromptControls>
  )
}

export const Default: Story = {
  render: (args) => <ModelAndContext label={args.label} />,
}

export const ContextOnly: Story = {
  args: {
    children: (
      <>
        <span aria-hidden className="flex-1" />
        <Context used={88_000} limit={200_000} tone={EContextRingTone.Neutral} />
      </>
    ),
  },
}
