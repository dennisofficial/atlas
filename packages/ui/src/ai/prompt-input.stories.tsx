import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'

import { Context, EContextRingTone } from './context'
import { EEffort, ModelSelector } from './model-selector'
import { EPromptAttachmentStatus, PromptInput, type PromptAttachment } from './prompt-input'

import { MODELS } from '../fixtures/agent'

const meta = {
  title: 'AI/Prompt Input',
  component: PromptInput,
  decorators: [
    (Story) => (
      <div className="w-[40rem] max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PromptInput>

export default meta

type Story = StoryObj<typeof meta>

export const Empty: Story = {}

export const WithText: Story = {
  args: { defaultValue: 'Add a story for every AI pattern' },
}

export const Busy: Story = {
  args: { defaultValue: 'Run the full suite', busy: true },
}

export const Sending: Story = {
  args: { defaultValue: 'Fix the flaky checkout test', sending: true },
}

export const WithAttachments: Story = {
  args: {
    attachments: [
      { id: '1', name: 'typecheck.log' },
      { id: '2', name: 'screenshot.png' },
    ],
  },
}

export const UploadStates: Story = {
  args: {
    onRetryAttachment: () => {},
    attachments: [
      {
        id: '1',
        name: 'report.pdf',
        status: EPromptAttachmentStatus.Uploading,
        progress: 0.4,
      },
      { id: '2', name: 'data.csv', status: EPromptAttachmentStatus.Ready },
      { id: '3', name: 'huge.zip', status: EPromptAttachmentStatus.Failed },
    ],
  },
}

const swatch = (fill: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${fill}"/></svg>`,
  )}`

export const WithImageAttachments: Story = {
  args: {
    attachments: [
      { id: '1', name: 'screenshot.png', previewUrl: swatch('#6366f1') },
      { id: '2', name: 'pasted-image-1.png', previewUrl: swatch('#10b981') },
      { id: '3', name: 'typecheck.log' },
    ],
    accept: 'image/*',
  },
}

function ComposedPrompt() {
  const [model, setModel] = useState('claude-sonnet')
  const [effort, setEffort] = useState(EEffort.Medium)
  const [attachments, setAttachments] = useState<PromptAttachment[]>([])
  const [sent, setSent] = useState<string[]>([])

  const handleAttach = (files: File[]) =>
    setAttachments((current) => [
      ...current,
      ...files.map((file) => ({
        id: `${file.name}-${file.size}`,
        name: file.name,
      })),
    ])
  const handleRemove = (id: string) =>
    setAttachments((current) => current.filter((item) => item.id !== id))
  const handleSubmit = (text: string) => setSent((current) => [...current, text])

  return (
    <div className="flex flex-col gap-3">
      {sent.map((text, index) => (
        <p key={index} className="rounded-md bg-muted px-3 py-2 text-sm">
          {text}
        </p>
      ))}
      <PromptInput
        attachments={attachments}
        onAttachFiles={handleAttach}
        onRemoveAttachment={handleRemove}
        onSubmit={handleSubmit}
      >
        <ModelSelector
          models={MODELS}
          value={model}
          onValueChange={setModel}
          effort={effort}
          onEffortChange={setEffort}
        />
        <Context
          used={52_400}
          limit={200_000}
          tone={EContextRingTone.Neutral}
          className="ml-auto"
        />
      </PromptInput>
    </div>
  )
}

export const Composed: Story = {
  render: () => <ComposedPrompt />,
}

const FAST_MODEL = {
  id: 'opus',
  label: 'Opus 5.5',
  provider: 'Anthropic',
  efforts: [EEffort.Low, EEffort.Medium, EEffort.High],
  fast: true,
}

export const ComposedWhileBusy: Story = {
  render: () => (
    <PromptInput busy queueWhileBusy placeholder="Queue a message for when Atlas is done…">
      <ModelSelector
        models={[FAST_MODEL]}
        value={FAST_MODEL.id}
        effort={EEffort.High}
        fast={false}
        onFastChange={() => undefined}
      />
      <Context used={88_000} limit={200_000} tone={EContextRingTone.Neutral} className="ml-auto" />
    </PromptInput>
  ),
}

export const QueueWhileBusy: Story = {
  args: {
    defaultValue: 'Also bump the storybook addons',
    busy: true,
    queueWhileBusy: true,
  },
}
