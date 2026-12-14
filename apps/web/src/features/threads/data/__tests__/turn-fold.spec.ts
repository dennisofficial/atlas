import { describe, expect, it } from 'bun:test'

import { EWorkAction, type WorkCall } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { ETurnFoldLabel } from '@dltech/atlas-client/transcript'

import { EEditBody } from '../transcript-edit-body'
import { ETranscriptKind, type TranscriptItem } from '../transcript-items'
import type { ToolCallItem } from '../transcript-tools'
import { ESegmentKind, ETurnKind, turnsOf, type AgentTurn } from '../transcript-turns'
import { turnFoldOf, turnFoldsOf } from '../turn-fold'

const at = (second: number): string => new Date(Date.UTC(2026, 10, 29, 10, 0, second)).toISOString()

const user = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.User,
  id,
  text: id,
  at: at(second),
})
const agent = (
  id: string,
  second: number,
  extra: { streaming?: boolean; stopped?: true } = {},
): TranscriptItem => ({
  kind: ETranscriptKind.Agent,
  id,
  text: id,
  streaming: extra.streaming ?? false,
  ...(extra.stopped === undefined ? {} : { stopped: extra.stopped }),
  at: at(second),
})
const thought = (id: string, second: number, stopped?: true): TranscriptItem => ({
  kind: ETranscriptKind.Thought,
  id,
  text: id,
  streaming: false,
  heldOpen: false,
  ...(stopped === undefined ? {} : { stopped }),
  at: at(second),
})
const WORK_COMMAND: WorkCall = {
  action: EWorkAction.Command,
  path: null,
  running: false,
  failed: false,
  live: 'Running ls',
}
const call = (id: string, extra: Partial<ToolCallItem> = {}): ToolCallItem => ({
  id,
  kind: EToolKind.Shell,
  state: EToolState.Done,
  label: 'ls',
  work: WORK_COMMAND,
  ...extra,
})
const tools = (id: string, second: number, calls: ToolCallItem[] = [call(`${id}-0`)]) =>
  ({ kind: ETranscriptKind.Tools, id, calls, at: at(second) }) satisfies TranscriptItem

const edit = (id: string, path: string, change?: ToolCallItem['change']): ToolCallItem =>
  call(id, { kind: EToolKind.Edit, path, ...(change === undefined ? {} : { change }) })

const diff = (added: number, removed: number): ToolCallItem['change'] => ({
  kind: EEditBody.Diff,
  added,
  removed,
  lines: [],
})

const turnOf = (items: TranscriptItem[], working = false): AgentTurn => {
  const turn = turnsOf({ items, working }).findLast(
    (entry): entry is AgentTurn => entry.kind === ETurnKind.Agent,
  )
  if (turn === undefined) throw new Error('no agent turn')
  return turn
}

const steerUser = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.User,
  id,
  text: id,
  steer: true,
  at: at(second),
})

const requestItem = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.Request,
  id,
  text: 'Run the build?',
  callId: `${id}-call`,
  prompt: 'Run the build?',
  state: 'pending',
  at: at(second),
})

const agentTurnsOf = (items: TranscriptItem[]): AgentTurn[] =>
  turnsOf({ items }).filter((entry): entry is AgentTurn => entry.kind === ETurnKind.Agent)

const endedItems: TranscriptItem[] = [
  user('u1', 0),
  tools('t1', 5),
  agent('a1', 10),
  tools('t2', 15),
  agent('a2', 20),
  tools('t3', 25),
  agent('a3', 30),
  tools('t4', 35),
  agent('final', 170),
]

describe('turnFoldOf', () => {
  it('folds an ended multi-update turn behind its final message', () => {
    const fold = turnFoldOf(turnOf(endedItems))

    expect(fold?.visibleTail.map((segment) => segment.id)).toEqual(['final'])
    expect(fold?.body.map((segment) => segment.kind)).toEqual([
      ESegmentKind.Work,
      ESegmentKind.Message,
      ESegmentKind.Work,
      ESegmentKind.Message,
      ESegmentKind.Work,
      ESegmentKind.Message,
      ESegmentKind.Work,
    ])
  })

  it('spans from the first body start to the answer', () => {
    const fold = turnFoldOf(turnOf(endedItems))

    expect(fold?.startedAt).toBe(at(0))
    expect(fold?.endedAt).toBe(at(170))
  })

  it('does not fold while the turn runs', () => {
    expect(turnFoldOf(turnOf(endedItems, true))).toBeNull()
  })

  it('does not fold when the turn ends on work with no final answer', () => {
    expect(turnFoldOf(turnOf([user('u1', 0), agent('a1', 5), tools('t1', 10)]))).toBeNull()
  })

  it('does not fold while the answer streams', () => {
    const items = [user('u1', 0), tools('t1', 5), agent('final', 10, { streaming: true })]

    expect(turnFoldOf(turnOf(items))).toBeNull()
  })

  it('does not fold a stopped answer', () => {
    const items = [user('u1', 0), tools('t1', 5), agent('final', 10, { stopped: true })]

    expect(turnFoldOf(turnOf(items))).toBeNull()
  })

  it('folds a resumed turn with a stopped intermediate message', () => {
    const items = [
      user('u1', 0),
      agent('a1', 5, { stopped: true }),
      tools('t1', 10),
      agent('final', 15),
    ]

    expect(turnFoldOf(turnOf(items))?.label).toBe(ETurnFoldLabel.Worked)
  })

  it('does not fold a stopped thought', () => {
    const items = [user('u1', 0), thought('th1', 5, true), agent('final', 10)]

    expect(turnFoldOf(turnOf(items))).toBeNull()
  })

  it('does not fold while a call awaits approval', () => {
    const waiting = tools('t1', 5, [call('c1', { state: EToolState.AwaitingApproval })])

    expect(turnFoldOf(turnOf([user('u1', 0), waiting, agent('final', 10)]))).toBeNull()
  })

  it('does not fold while a call still runs', () => {
    const running = tools('t1', 5, [call('c1', { state: EToolState.Running })])

    expect(turnFoldOf(turnOf([user('u1', 0), running, agent('final', 10)]))).toBeNull()
  })

  it('folds despite a failed tool call', () => {
    const failed = tools('t1', 5, [call('c1', { state: EToolState.Error, errorText: 'boom' })])

    expect(
      turnFoldOf(
        turnOf([user('u1', 0), failed, agent('a1', 8), tools('t2', 9), agent('final', 10)]),
      )?.label,
    ).toBe(ETurnFoldLabel.Worked)
  })

  it('does not fold a reply with no work before it', () => {
    expect(turnFoldOf(turnOf([user('u1', 0), agent('final', 5)]))).toBeNull()
  })

  it('carries the files changed in the body', () => {
    const edits = tools('t1', 5, [edit('e1', 'a.ts', diff(4, 1))])

    expect(
      turnFoldOf(turnOf([user('u1', 0), edits, agent('a1', 8), tools('t2', 9), agent('final', 10)]))
        ?.files,
    ).toEqual({
      count: 1,
      added: 4,
      removed: 1,
    })
  })

  it('keeps the images the model read in view while folded', () => {
    const shot = call('r1', {
      kind: EToolKind.Read,
      label: 'shot.png',
      image: {
        id: 'r1#image',
        picture: {
          kind: 'media',
          media: { hash: 'f'.repeat(64), mediaType: 'image/png', size: 4, width: 2, height: 2 },
        },
        alt: 'shot.png',
      },
    })
    const fold = turnFoldOf(
      turnOf([user('u1', 0), tools('t1', 5, [shot]), tools('t2', 8), agent('final', 10)]),
    )

    expect(fold?.shownWhenFolded.map((segment) => segment.kind)).toEqual([ESegmentKind.Images])
    expect(fold?.body.length).toBe(3)
  })

  it('keeps the message right after an image in view as its caption', () => {
    const shot = call('r1', {
      kind: EToolKind.Read,
      label: 'shot.png',
      image: {
        id: 'r1#image',
        picture: {
          kind: 'media',
          media: { hash: 'f'.repeat(64), mediaType: 'image/png', size: 4, width: 2, height: 2 },
        },
        alt: 'shot.png',
      },
    })
    const fold = turnFoldOf(
      turnOf([
        user('u1', 0),
        tools('t1', 5, [shot]),
        agent('caption', 6),
        tools('t2', 8),
        agent('final', 10),
      ]),
    )

    expect(fold?.shownWhenFolded.map((segment) => segment.id)).toEqual([
      'turn:u1:images:t1',
      'caption',
    ])
  })
})

describe('turnFoldOf files', () => {
  const filesOf = (calls: ToolCallItem[]) =>
    turnFoldOf(
      turnOf([
        user('u1', 0),
        tools('t1', 5, calls),
        agent('a1', 8),
        tools('t2', 9),
        agent('final', 10),
      ]),
    )?.files

  it('adds the line total of written content to the added count', () => {
    const written = edit('e1', 'new.ts', {
      kind: EEditBody.Content,
      text: 'x',
      firstLine: 1,
      total: 42,
    })

    expect(filesOf([written])).toEqual({ count: 1, added: 42, removed: 0 })
  })

  it('counts an edited path with no change body', () => {
    expect(filesOf([edit('e1', 'a.ts')])).toEqual({ count: 1, added: 0, removed: 0 })
  })

  it('sums distinct paths and ignores edits without a path', () => {
    const calls = [
      edit('e1', 'a.ts', diff(10, 2)),
      edit('e2', 'a.ts', diff(5, 3)),
      call('c1', { kind: EToolKind.Edit }),
    ]

    expect(filesOf(calls)).toEqual({ count: 1, added: 15, removed: 5 })
  })

  it('is null with no edits', () => {
    expect(filesOf([call('c1')])).toBeNull()
  })
})

describe('turnFoldsOf neighbours', () => {
  it('labels a stopped turn', () => {
    const items = [
      user('u1', 0),
      tools('t1', 5),
      agent('a1', 8),
      tools('t2', 10),
      agent('final', 15, { stopped: true }),
    ]
    const [turn] = agentTurnsOf(items)

    expect(turn === undefined ? null : turnFoldsOf(turnsOf({ items })).get(turn.id)).toMatchObject({
      label: ETurnFoldLabel.Stopped,
    })
  })

  it('splits a steered turn into worked then continued', () => {
    const items = [
      user('u1', 0),
      tools('t1', 5),
      agent('a1', 8),
      tools('t2', 9),
      steerUser('u2', 10),
      tools('t3', 15),
      agent('a2', 18),
      tools('t4', 19),
      agent('final', 25),
    ]
    const turns = turnsOf({ items })
    const folds = turnFoldsOf(turns)
    const [first, second] = agentTurnsOf(items)

    expect(first === undefined ? null : folds.get(first.id)?.label).toBe(ETurnFoldLabel.Worked)
    expect(second === undefined ? null : folds.get(second.id)?.label).toBe(ETurnFoldLabel.Continued)
    expect(first === undefined ? null : folds.get(first.id)?.visibleTail).toEqual([])
  })

  it('opens the run after an answered request as continued', () => {
    const items = [
      user('u1', 0),
      tools('t1', 5),
      agent('a1', 8),
      tools('t2', 9),
      requestItem('r1', 10),
      tools('t3', 15),
      agent('a2', 18),
      tools('t4', 19),
      agent('final', 25),
    ]
    const turns = turnsOf({ items })
    const folds = turnFoldsOf(turns)
    const [, second] = agentTurnsOf(items)

    expect(second === undefined ? null : folds.get(second.id)?.label).toBe(ETurnFoldLabel.Continued)
  })

  it('keeps a failed call the fold would hide as a call row', () => {
    const failed = call('c-fail', { name: 'bash', state: EToolState.Error, errorText: 'boom' })
    const items = [
      user('u1', 0),
      tools('t1', 5, [call('c-ok', { name: 'bash' }), failed]),
      agent('a1', 7),
      tools('t2', 8),
      agent('final', 10),
    ]
    const fold = turnFoldOf(turnOf(items))

    expect(fold?.rows.map((row) => (row.kind === 'call' ? row.call.id : row.segment.id))).toContain(
      'c-fail',
    )
  })

  it('leaves a turn open when the fold would hide only one part', () => {
    expect(turnFoldOf(turnOf([user('u1', 0), tools('t1', 5), agent('final', 10)]))).toBeNull()
  })
})
