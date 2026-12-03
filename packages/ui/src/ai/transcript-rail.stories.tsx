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

type ScriptLine = { id: string; text: string; reply: string; more: number }

const LONG_REPLY = [
  'Here is the checkout run before I touch the rail. The pane is a full-width surface, the reading column is centred inside it, and the rail hangs on the pane, not on the column.',
  'That distinction is the whole change. When the rail was anchored to the column it moved every time the pane resized, so opening the details panel slid the ticks sideways and left a wide empty strip between the sidebar and the first tick.',
  'Anchoring to the pane keeps the ticks still while the column recentres under them, which is what makes the rail read as a fixed instrument rather than part of the message flow.',
  'The second thing in this run is the spacing. A column of evenly spaced ticks made a short session look sparse and a long one look like a dotted line, and neither matched the reference.',
  'A tick now sits where its message sits, so the gaps between ticks are the gaps between messages. A one-line prompt under a twelve-paragraph reply leaves a long empty stretch, and that stretch is the truth of the transcript.',
  'Each tick covers the whole rail, and the finger picks the nearest one. Moving the pointer down the rail walks the marks in order, and the hovered mark lengthens so the eye can follow it.',
  'The last piece is the distance fade. Brightness is a function of how far the reader is from the message, measured in marks, so a long reply dims its neighbours instead of leaving them flat until they cross the viewport edge.',
  'The anchor sits a third of the way down the viewport, which is where the eye rests while reading. Anything above it has been passed, anything below is still ahead, and the fade is symmetric around it.',
  'Reach is one and a half marks. At the anchor a tick is at full strength; one mark away it is two thirds lit; a mark and a half away it is at rest.',
  'Because the measurement is in marks rather than pixels, a short turn and a long turn fade over the same share of the rail instead of the long one holding a bright spot far longer.',
  'That is the whole model: one anchor, one place, a linear falloff over a reach of a mark and a half, and a CSS transition on the tick opacity so a fast wheel does not flicker.',
  'If this reads right in the story, the same numbers go to the terminal rail and the phone rail, because the maths lives in one place and each surface only feeds it offsets and an anchor.',
].join('\n\n')

const LONG_PROMPT = [
  '## Can we tighten the rail?',
  '',
  'Three things bother me on this transcript:',
  '',
  '1. the ticks line up instead of sitting where their messages sit',
  '2. the rail is on the wrong side of the pane',
  '3. a tick is either on or off, so a long reply has no landmark',
  '',
  'The state I want is something like:',
  '',
  '```ts',
  'const position = offset / total',
  '```',
  '',
  'A tick at rest is dim, a tick near the reader is bright, and everything between fades by distance. If I scroll into the middle of a long reply I should still see where the next message is.',
].join('\n')

const REPLY_TAIL = [
  'The ticket is one control now: pointer down the rail, the nearest message previews, and a click jumps. The arrow keys walk the same list for anyone who cannot point.',
  'Positions come from the list offsets over the whole scroll size, so the rail reads as a minimap of the transcript rather than a second list beside it.',
  'The card opens to the left of the tick so it never runs under the scrollbar, and it stays inside the pane at any width where the rail is shown at all.',
  'Unloaded history is estimated above the first loaded message, so the top of the rail holds the whole run even before I scroll back into it.',
  'On the phone the same rail already runs down the right edge, and the visual language is the same: short ticks, dim at rest, one lengthens under the finger.',
]

const SCRIPT: ScriptLine[] = [
  {
    id: 'u1',
    text: 'Codex has a really nice feature that I like that can allow a user to quickly jump around the transcript. It is like a scrollbar with markers for my messages.',
    reply:
      'That is the transcript rail Codex shipped. Each of your messages gets a tick on the right edge of the transcript, and hovering a tick previews the message so you can jump straight to it.',
    more: 2,
  },
  {
    id: 'u2',
    text: '1. For iOS will be tricky since the transcript is full width',
    reply:
      'Noted. On iOS the transcript runs edge to edge, so the rail overlays the content. That rail already exists, and this change brings web and desktop to the same shape.',
    more: 0,
  },
  {
    id: 'u3',
    text: "Also, show screenshots of how it'll look like before working on it",
    reply: LONG_REPLY,
    more: 0,
  },
  {
    id: 'u4',
    text: 'Can the hover card also show how full the context window was at that message?',
    reply:
      'The card stays a single line of the message. A context snapshot cannot tell which message benefits from summarising up to here, so no percent and no token count.',
    more: 3,
  },
  {
    id: 'u5',
    text: 'Good, compacted. Now make the ticks brighter while their message is on screen',
    reply:
      'Done. Each tick reads how close the reader is to its message and brightens as it comes nearer, instead of switching on when the message enters the viewport.',
    more: 1,
  },
  {
    id: 'u6',
    text: 'The pill card clips at the top of the viewport when I hover the first tick',
    reply:
      'The card is clamped into the rail, so the first tick and the last tick both keep the whole card on screen.',
    more: 0,
  },
  {
    id: 'u7',
    text: 'Keep the rail on web and desktop only for now.',
    reply:
      'The rail is scoped to web and desktop first; iOS keeps the rail it has and the terminal keeps its column.',
    more: 4,
  },
  {
    id: 'u8',
    text: 'Hide the rail when a session has only one message.',
    reply: 'A single message has nowhere to jump, so the rail renders nothing below two marks.',
    more: 0,
  },
  {
    id: 'u9',
    text: 'The column should not run past the viewport when a session has many messages.',
    reply:
      'The rail spans the transcript viewport with a small inset top and bottom, and the ticks compress into their true positions, so a long session never runs past the pane.',
    more: 5,
  },
  {
    id: 'u10',
    text: 'The rail should stay attached to the pane when I open the app sidebar.',
    reply:
      'The rail anchors to the right edge of the transcript pane, so it stays put whether the app sidebar is open or closed. The ticks hide once the gutter beside the reading column is too narrow for them.',
    more: 1,
  },
  {
    id: 'u11',
    text: 'What happens to follow mode when I click a tick?',
    reply:
      'Clicking a tick detaches follow mode, so the list stays where you put it instead of snapping back to the bottom while a turn is still running.',
    more: 0,
  },
  {
    id: 'u12',
    text: 'And the ticks after I scroll by wheel?',
    reply:
      'Every scroll pass recomputes the reading anchor, so the ticks light up as you approach their message and fade as you move away from it.',
    more: 2,
  },
  {
    id: 'u13',
    text: 'Can I reach the rail with the keyboard?',
    reply:
      'The rail is one slider control: focus it, walk the marks with the arrow keys, and press Enter to jump to the previewed message.',
    more: 0,
  },
  {
    id: 'u14',
    text: 'Show me the story on a narrow window too.',
    reply:
      'Below roughly a 62rem pane the gutter beside the reading column is narrower than the rail, so the rail hides instead of crowding the message text.',
    more: 4,
  },
  {
    id: 'u15',
    text: 'Ship it on web first.',
    reply: 'There are no more questions on the web rail, so this is what ships.',
    more: 0,
  },
  {
    id: 'u16',
    text: LONG_PROMPT,
    reply:
      'All three are in: the ticks sit where their messages sit, the rail hangs on the right next to the scrollbar, and every tick fades by how far the reader is from its message.',
    more: 1,
  },
]

const marksOf = (lines: readonly ScriptLine[]): TranscriptRailMark[] =>
  lines.map((line) => ({
    key: line.id,
    preview: line.text.replace(/\s+/g, ' ').trim(),
    text: line.text,
  }))

const replyOf = (line: ScriptLine): string =>
  [line.reply, ...REPLY_TAIL.slice(0, line.more)].join('\n\n')

const positionsOf = (offsets: readonly (number | null)[], total: number): number[] =>
  offsets.map((offset) => (offset === null || total <= 0 ? 0 : Math.min(1, offset / total)))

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

function RailStory({ title, lines }: { title: string; lines: readonly ScriptLine[] }) {
  const marks = marksOf(lines)
  return (
    <div className="flex h-[calc(100dvh-2rem)] bg-background text-foreground">
      <div aria-hidden className="h-full w-72 shrink-0 border-r border-border bg-sidebar" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center border-b border-border px-4">
          <span className="truncate text-sm font-medium">{title}</span>
        </div>
        <div className="min-h-0 flex-1">
          <Chat
            renderRail={(rail) => {
              const offsets = rail.offsetsOf(marks.map((mark) => mark.key))
              return (
                <TranscriptRail
                  marks={marks}
                  positions={positionsOf(offsets, rail.scrollSizeOf())}
                  focus={focusAroundOf(
                    offsets.map((offset) => offset ?? 0),
                    rail.anchor,
                  )}
                  onJump={rail.jumpToId}
                />
              )
            }}
          >
            {lines.map((line) => (
              <ChatItem key={line.id} id={line.id}>
                <UserMessage>{line.text}</UserMessage>
                <AgentMessage>{replyOf(line)}</AgentMessage>
              </ChatItem>
            ))}
          </Chat>
        </div>
        <div className="shrink-0 px-4 pb-4">
          <div className="mx-auto w-full max-w-4xl rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            Message Atlas…
          </div>
        </div>
      </div>
    </div>
  )
}

const DENSE_SCRIPT: ScriptLine[] = Array.from({ length: 400 }, (_, index) => ({
  id: `d${index + 1}`,
  text: `Dense rail message ${index + 1}. The rail keeps a mark for every operator message, so a long session needs one.`,
  reply: `Reply to message ${index + 1}.`,
  more: index % 3,
}))

export const Default: Story = {
  args: {
    marks: marksOf(SCRIPT),
    focus: [],
    positions: [],
    onJump: () => undefined,
  },
  render: () => <RailStory title="Transcript rail" lines={SCRIPT} />,
}

export const Dense: Story = {
  args: {
    marks: marksOf(DENSE_SCRIPT),
    focus: [],
    positions: [],
    onJump: () => undefined,
  },
  render: () => <RailStory title="Transcript rail, 400 marks" lines={DENSE_SCRIPT} />,
}
