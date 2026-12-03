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
    text: 'Codex has a really nice feature that I like that can allow a user to quickly jump around the transcript. It is like a scrollbar with markers for my messages.',
    reply:
      'That is the transcript rail Codex shipped. Each of your messages gets a tick on the left edge of the transcript, and hovering a tick previews the message so you can jump straight to it.',
  },
  {
    id: 'u2',
    text: '1. For iOS will be tricky since the transcript is full width',
    reply:
      'Noted. On iOS the transcript runs edge to edge, so the rail would have to overlay the content or hide behind a gesture. I will scope this to web and desktop first.',
  },
  {
    id: 'u3',
    text: "Also, show screenshots of how it'll look like before working on it",
    reply:
      'I will put together screenshots of the rail at rest, on hover with the preview card, and the in-view highlight before touching product code.',
  },
  {
    id: 'u4',
    text: 'Can the hover card also show how full the context window was at that message?',
    reply:
      'The card stays a single line of the message. A context snapshot cannot tell which message benefits from summarising up to here, so no percent and no token count.',
  },
  {
    id: 'u5',
    text: 'Good, compacted. Now make the ticks brighter while their message is on screen',
    reply:
      'Done. Each tick reads the scroll position of its message and brightens while that message is inside the viewport.',
  },
  {
    id: 'u6',
    text: 'The pill card clips at the top of the viewport when I hover the first tick',
    reply:
      'The card flips below the tick when there is no room above it, and it never leaves the transcript column.',
  },
  {
    id: 'u7',
    text: 'Keep the rail on web and desktop only for now.',
    reply: 'The rail is scoped to web and desktop first; iOS is a follow-up in the same release.',
  },
  {
    id: 'u8',
    text: 'Hide the rail when a session has only one message.',
    reply: 'A single message has nowhere to jump, so the rail renders nothing below two marks.',
  },
  {
    id: 'u9',
    text: 'The column should not run past the viewport when a session has many messages.',
    reply: 'The pitch shrinks to fit, so the column never runs past 70% of the viewport.',
  },
  {
    id: 'u10',
    text: 'The rail should stay attached to the column when I open the app sidebar.',
    reply:
      'The rail anchors to the transcript column, not the window. Widening the pane moves the column and the rail moves with it, and the ticks hide once the gutter gets too narrow.',
  },
  {
    id: 'u11',
    text: 'What happens to follow mode when I click a tick?',
    reply:
      'Clicking a tick detaches follow mode, so the list stays where you put it instead of snapping back to the bottom while a turn is still running.',
  },
  {
    id: 'u12',
    text: 'And the ticks after I scroll by wheel?',
    reply:
      'Every scroll pass reads the visible item range, so the ticks brighten and dim as their messages enter and leave the viewport.',
  },
  {
    id: 'u13',
    text: 'Can I reach the rail with the keyboard?',
    reply:
      'Each tick is a button whose label is the message, so Tab reaches the rail and Enter jumps to the message.',
  },
  {
    id: 'u14',
    text: 'Show me the story on a narrow window too.',
    reply:
      'Below roughly sixty rem of pane width the gutter is narrower than the rail, so the rail hides instead of crowding the message text.',
  },
  {
    id: 'u15',
    text: 'Ship it on web first.',
    reply: 'There are no more questions on the web rail, so this is what ships.',
  },
]

function RailStory({ lines }: { lines: readonly ScriptLine[] }) {
  return (
    <div className="@container relative h-[calc(100dvh-2rem)] overflow-hidden bg-background text-foreground">
      <Chat
        renderRail={(rail) => (
          <TranscriptRail
            marks={lines.map((line) => ({ key: line.id, preview: line.text }))}
            visibleKeys={new Set(rail.visibleIds)}
            onJump={rail.jumpToId}
          />
        )}
      >
        {lines.map((line) => (
          <ChatItem key={line.id} id={line.id}>
            <UserMessage>{line.text}</UserMessage>
            <AgentMessage>{line.reply}</AgentMessage>
          </ChatItem>
        ))}
      </Chat>
    </div>
  )
}

const DENSE_SCRIPT: ScriptLine[] = Array.from({ length: 400 }, (_, index) => ({
  id: `d${index + 1}`,
  text: `Dense rail message ${index + 1}. The column keeps a mark for every operator message, so a long session needs one.`,
  reply: `Reply to message ${index + 1}.`,
}))

export const Default: Story = {
  args: {
    marks: SCRIPT.map((line) => ({ key: line.id, preview: line.text })),
    visibleKeys: new Set(),
    onJump: () => undefined,
  },
  render: () => <RailStory lines={SCRIPT} />,
}

export const Dense: Story = {
  args: {
    marks: DENSE_SCRIPT.map((line) => ({ key: line.id, preview: line.text })),
    visibleKeys: new Set(),
    onJump: () => undefined,
  },
  render: () => <RailStory lines={DENSE_SCRIPT} />,
}
