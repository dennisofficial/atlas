import type { Meta, StoryObj } from '@storybook/react'

import { Chat, ChatItem } from './chat'
import { AgentMessage, UserMessage } from './message'
import { TranscriptRail } from './transcript-rail'

const meta = {
  title: 'AI/TranscriptRail',
  component: TranscriptRail,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TranscriptRail>

export default meta

type Story = StoryObj<typeof meta>

type ScriptLine = { id: string; text: string; reply: string }

const SCRIPT: ScriptLine[] = [
  {
    id: 'u1',
    text: 'Codex has a really nice feature that can let a user jump around the transcript with a scrollbar marked by their messages.',
    reply:
      'Hover a tick to preview a message, and click it to jump so the message sits at the top.',
  },
  {
    id: 'u2',
    text: 'Keep the rail only on web and desktop for now.',
    reply: 'The rail is scoped to web and desktop first; iOS is a follow-up.',
  },
  {
    id: 'u3',
    text: 'Also show screenshots of how it will look before working on it.',
    reply: 'These are the ticks at rest, the hover card, and the in-view highlight.',
  },
  {
    id: 'u4',
    text: 'Can the in-view ticks read brighter than the rest?',
    reply: 'Each tick reads the messages in the viewport and brightens while one is on screen.',
  },
  {
    id: 'u5',
    text: 'Good. Now make the column compact when a session has many messages.',
    reply: 'The pitch shrinks to fit, so the column never runs past 70% of the viewport.',
  },
  {
    id: 'u6',
    text: 'The card should never carry a percentage or a token count.',
    reply: 'The card holds one line of the message and nothing else.',
  },
  {
    id: 'u7',
    text: 'Hide the rail below two messages.',
    reply: 'A single message has nowhere to jump, so the rail renders nothing.',
  },
  {
    id: 'u8',
    text: 'Ship it on web first.',
    reply: 'There are no more questions on the web rail, so this is what ships.',
  },
]

function RailStory() {
  return (
    <div className="@container relative h-[calc(100dvh-2rem)] overflow-hidden bg-background text-foreground">
      <Chat
        renderRail={(rail) => (
          <TranscriptRail
            marks={SCRIPT.map((line) => ({ key: line.id, preview: line.text }))}
            visibleKeys={new Set(rail.visibleIds)}
            onJump={rail.jumpToId}
          />
        )}
      >
        {SCRIPT.map((line) => (
          <ChatItem key={line.id} id={line.id}>
            <UserMessage>{line.text}</UserMessage>
            <AgentMessage>{line.reply}</AgentMessage>
          </ChatItem>
        ))}
      </Chat>
    </div>
  )
}

export const Default: Story = {
  args: {
    marks: SCRIPT.map((line) => ({ key: line.id, preview: line.text })),
    visibleKeys: new Set(),
    onJump: () => undefined,
  },
  render: () => <RailStory />,
}
