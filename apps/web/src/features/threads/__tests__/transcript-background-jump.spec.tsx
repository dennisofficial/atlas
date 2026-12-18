import { describe, expect, it } from 'bun:test'
import { isValidElement, type ReactElement, type ReactNode } from 'react'

import { workSummaryOf, ECardMemberKind } from '@dltech/atlas-client/transcript'
import { EAgentStatus } from '@dltech/atlas-core'
import { ChatItem } from '@dltech/atlas-ui/ai/chat'

import { backgroundFeedRunsOf, foldedRunOf, type BackgroundRun } from '../data/background-rows'
import { EFeedRow, type FeedRow } from '../data/transcript-spawn-feed'
import {
  ESegmentKind,
  ETurnKind,
  type AgentTurn,
  type ImagesSegment,
  type MessageSegment,
  type WorkSegment,
} from '../data/transcript-turns'
import { ENoticeTone, ETranscriptKind } from '../data/transcript-items'
import { BackgroundRunView, type RenderFeedRow } from '../transcript/background-run'
import { GalleryTurn } from '../transcript/transcript-gallery'
import { SegmentView } from '../transcript/transcript-segment'

const at = (second: number) => `2026-12-17T10:00:${String(second).padStart(2, '0')}.000Z`

const messageSegment = (args: { id: string; text: string }): MessageSegment => ({
  kind: ESegmentKind.Message,
  id: args.id,
  item: {
    kind: ETranscriptKind.Agent,
    id: args.id,
    text: args.text,
    streaming: false,
    at: at(2),
  },
  final: true,
})

const imagesSegment = (id: string): ImagesSegment => ({
  kind: ESegmentKind.Images,
  id,
  images: [],
  at: at(1),
})

const workSegment = (id: string): WorkSegment => ({
  kind: ESegmentKind.Work,
  id,
  items: [],
  summary: workSummaryOf([]),
  running: false,
  startedAt: at(1),
  endedAt: at(1),
})

const agentTurn = (args: { id: string; segments: AgentTurn['segments'] }): AgentTurn => ({
  kind: ETurnKind.Agent,
  id: args.id,
  segments: args.segments,
  spawns: [],
  running: false,
})

const turnRow = (turn: AgentTurn): FeedRow => ({
  kind: EFeedRow.Turn,
  id: turn.id,
  turn,
})

const cardRow: FeedRow = {
  kind: EFeedRow.Spawns,
  id: 'thr_child',
  members: [
    {
      kind: ECardMemberKind.Agent,
      item: {
        kind: ETranscriptKind.Spawn,
        id: 'evt_thr_child',
        agentId: 'thr_child',
        agentType: 'explore',
        intent: 'vault audit',
        status: EAgentStatus.Finished,
        at: at(1),
        endedAt: at(2),
      },
    },
  ],
}

const shellEndTurn = (id: string): FeedRow => ({
  kind: EFeedRow.Turn,
  id,
  turn: {
    kind: ETurnKind.Notice,
    id,
    item: {
      kind: ETranscriptKind.Notice,
      id,
      title: 'Background shell `ls` completed (exit code 0)',
      body: '',
      tone: ENoticeTone.Ok,
      shellEnded: true,
      at: at(1),
    },
  },
})

const caption = messageSegment({ id: 'caption', text: 'Look at this' })
const answer = messageSegment({ id: 'answer', text: 'Final answer' })
const rows: FeedRow[] = [
  turnRow(agentTurn({ id: 'turn1', segments: [workSegment('w1'), imagesSegment('i1'), caption] })),
  shellEndTurn('n1'),
  turnRow(agentTurn({ id: 'turn2', segments: [answer] })),
  cardRow,
]

const runOf = (): BackgroundRun => {
  const folded = runs().find((run) => run.id === 'turn1')
  if (folded === undefined) throw new Error('expected a background run')
  return folded
}

const runs = (): BackgroundRun[] =>
  backgroundFeedRunsOf({ rows, answers: new Set(['answer']), running: false })

const foldedOf = (): BackgroundRun & { fold: NonNullable<BackgroundRun['fold']> } => {
  const folded = foldedRunOf(runOf())
  if (folded === null) throw new Error('expected a folded background run')
  return folded
}

const renderRow: RenderFeedRow = ({ row }) => <ChatItem key={row.id} id={row.id} />

const view = (open: boolean): ReactNode =>
  BackgroundRunView({
    run: foldedOf(),
    renderRow,
    now: 0,
    onOpenChanges: null,
    resume: null,
    open,
    onToggle: () => undefined,
  })

type AnyElement = ReactElement<{
  id?: string
  turnId?: string
  segment?: unknown
  children?: ReactNode
}>

const childrenOf = (node: ReactNode): AnyElement[] => {
  if (Array.isArray(node)) return node.flatMap((child) => childrenOf(child))
  if (!isValidElement<{ children?: ReactNode }>(node)) return []
  const element = node as AnyElement
  return [element, ...childrenOf(element.props.children)]
}

describe('background run navigation', () => {
  it('renders an expanded run as top-level chat items per row so jumps can find them', () => {
    const nodes = view(true)
    expect(Array.isArray(nodes)).toBe(true)
    const ids = (nodes as AnyElement[]).map((node) => node.props.id)
    expect(ids).toContain('turn1')
    expect(ids).toContain('turn2')
    for (const node of nodes as AnyElement[]) expect(node.type).toBe(ChatItem)
  })

  it('renders a landed card as its own run below the run it followed', () => {
    expect(runs().map((run) => run.id)).toEqual(['turn1', 'thr_child'])
    expect(runs()[1]?.fold).toBeNull()
  })

  it('wraps each shown segment in the gallery turn that owns it', () => {
    const collapsed = childrenOf(view(false))
    const turns = collapsed.filter((node) => node.type === GalleryTurn)
    const segmentViews = collapsed.filter((node) => node.type === SegmentView)
    const captionView = segmentViews.find((node) => node.props.segment === caption)
    const answerView = segmentViews.find((node) => node.props.segment === answer)
    expect(captionView).toBeDefined()
    expect(answerView).toBeDefined()

    const contains = (turn: AnyElement, target: AnyElement | undefined): boolean =>
      childrenOf(turn.props.children).includes(target as AnyElement)

    const captionTurn = turns.find(
      (node) => node.props.turnId === 'turn1' && contains(node, captionView),
    )
    const answerTurn = turns.find(
      (node) => node.props.turnId === 'turn2' && contains(node, answerView),
    )
    expect(captionTurn).toBeDefined()
    expect(answerTurn).toBeDefined()
  })
})
