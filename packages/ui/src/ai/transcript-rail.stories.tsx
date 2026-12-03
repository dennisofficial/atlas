import type { Meta, StoryObj } from '@storybook/react'

import { Chat, ChatItem } from './chat'
import { AgentMessage, UserMessage } from './message'
import { TranscriptRail, type TranscriptRailMark } from './transcript-rail'

const meta = {
  title: 'AI/TranscriptRail',
  component: TranscriptRail,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TranscriptRail>

export default meta

type Story = StoryObj<typeof meta>

type ScriptLine = { id: string; text: string; reply: string }

const LONG_REPLY = [
  'Here is the checkout run before I touch the rail. The pane is a full-width surface, the reading column is centred inside it, and the rail hangs on the pane, not on the column.',
  'That distinction is the whole change. When the rail was anchored to the column it moved every time the pane resized, so opening the details panel slid the ticks sideways and left a wide empty strip between the sidebar and the first tick.',
  'Anchoring to the pane keeps the ticks still while the column recentres under them, which is what makes the rail read as a fixed instrument rather than part of the message flow.',
  'The second thing in this run is the spacing. Twenty pixels between ticks made a short session look sparse and a long one look like a dotted line, and neither matched the reference.',
  'Ten pixels is close enough to the reference that the ticks read as a column of marks rather than a list, and the hover fisheye still resolves at that pitch because the widths step 40, 24, 16, 12.',
  'Each tick owns its whole row now, so the pointer never falls into a dead gap between two marks. The row is ten pixels tall and forty-four wide, and the hit areas tile the rail with no seam.',
  'The last piece is the distance fade. Brightness is a function of how far the reader is from the message, measured in marks, so a long reply dims its neighbours instead of leaving them flat until they cross the viewport edge.',
  'The anchor sits a third of the way down the viewport, which is where the eye rests while reading. Anything above it has been passed, anything below is still ahead, and the fade is symmetric around it.',
  'Reach is one and a half marks. At the anchor a tick is at full strength; one mark away it is two thirds lit; a mark and a half away it is at rest.',
  'Because the measurement is in marks rather than pixels, a short turn and a long turn fade over the same share of the column instead of the long one holding a bright spot far longer.',
  'That is the whole model: one anchor, one place, a linear falloff over a reach of a mark and a half, and a CSS transition on the tick opacity so a fast wheel does not flicker.',
  'If this reads right in the story, the same numbers go to the terminal rail and the phone rail, because the maths lives in one place and each surface only feeds it offsets and an anchor.',
].join('\n\n')

const LONG_PROMPT = [
  '## Can we tighten the rail?',
  '',
  'Three things bother me on this transcript:',
  '',
  '1. the ticks sit next to the column instead of the pane edge',
  '2. twenty pixels of pitch reads like a dotted line',
  '3. a tick is either on or off, so a long reply has no landmark',
  '',
  'The state I want is something like:',
  '',
  '```ts',
  'const focus = railFocusOf({ offsets, anchor })',
  '```',
  '',
  'A tick at rest is dim, a tick near the reader is bright, and everything between fades by distance. If I scroll into the middle of a long reply I should still see where the next message is.',
].join('\n')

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
    reply: LONG_REPLY,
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
      'Done. Each tick reads how close the reader is to its message and brightens as it comes nearer, instead of switching on when the message enters the viewport.',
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
      'The rail anchors to the left edge of the transcript pane, so it stays put whether the app sidebar is open or closed. The ticks hide once the gutter between the pane edge and the column is too narrow for them.',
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
      'Every scroll pass recomputes the reading anchor, so the ticks light up as you approach their message and fade as you move away from it.',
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
      'Below roughly a 62rem pane the gutter left of the column is narrower than the rail, so the rail hides instead of crowding the message text.',
  },
  {
    id: 'u15',
    text: 'Ship it on web first.',
    reply: 'There are no more questions on the web rail, so this is what ships.',
  },
  {
    id: 'u16',
    text: LONG_PROMPT,
    reply:
      'All three are in: the ticks hang on the pane edge, the pitch is ten, and every tick fades by how far the reader is from its message.',
  },
]

const marksOf = (lines: readonly ScriptLine[]): TranscriptRailMark[] =>
  lines.map((line) => ({
    key: line.id,
    preview: line.text.replace(/\s+/g, ' ').trim(),
    text: line.text,
  }))

const RAIL_REACH_MARKS = 1.5

const focusAroundOf = (offsets: readonly number[], anchor: number): number[] => {
  const next = offsets.findIndex((offset) => offset > anchor)
  const start = offsets[next - 1] ?? anchor
  const end = offsets[next] ?? start
  const place =
    next < 0
      ? Math.max(0, offsets.length - 1)
      : next === 0
        ? 0
        : next - 1 + (anchor - start) / Math.max(1, end - start)
  return offsets.map((_, index) => Math.max(0, 1 - Math.abs(index - place) / RAIL_REACH_MARKS))
}

const MARKS = marksOf(SCRIPT)

function RailStory({ lines }: { lines: readonly ScriptLine[] }) {
  const marks = marksOf(lines)
  return (
    <div className="flex h-[calc(100dvh-2rem)] bg-background text-foreground">
      <div aria-hidden className="h-full w-72 shrink-0 border-r border-border bg-sidebar" />
      <div className="min-w-0 flex-1 overflow-hidden">
        <Chat
          renderRail={(rail) => (
            <TranscriptRail
              marks={marks}
              focus={focusAroundOf(rail.offsetsOf(marks.map((mark) => mark.key)), rail.anchor)}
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
    </div>
  )
}

const DENSE_SCRIPT: ScriptLine[] = Array.from({ length: 400 }, (_, index) => ({
  id: `d${index + 1}`,
  text: `Dense rail message ${index + 1}. The column keeps a mark for every operator message, so a long session needs one.`,
  reply: `Reply to message ${index + 1}.`,
}))

const DENSE_MARKS = marksOf(DENSE_SCRIPT)

export const Default: Story = {
  args: {
    marks: MARKS,
    focus: [],
    onJump: () => undefined,
  },
  render: () => <RailStory lines={SCRIPT} />,
}

export const Dense: Story = {
  args: {
    marks: DENSE_MARKS,
    focus: [],
    onJump: () => undefined,
  },
  render: () => <RailStory lines={DENSE_SCRIPT} />,
}
