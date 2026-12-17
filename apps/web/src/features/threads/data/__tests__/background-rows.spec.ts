import { describe, expect, it } from 'bun:test'

import { EShellTone, EWorkAction, type WorkCall } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import {
  absorbsShellEnding,
  backgroundFeedRunsOf,
  foldedRunOf,
  type BackgroundRun,
} from '../background-rows'
import { ENoticeTone, ETranscriptKind, type TranscriptItem } from '../transcript-items'
import type { ToolCallItem } from '../transcript-tools'
import { feedRowsOf, type SpawnFeed } from '../transcript-spawn-feed'
import { ETurnKind, turnsOf } from '../transcript-turns'

const at = (second: number): string => new Date(Date.UTC(2026, 11, 11, 10, 0, second)).toISOString()

const WORK_COMMAND: WorkCall = {
  action: EWorkAction.Command,
  path: null,
  running: false,
  failed: false,
  live: 'Running ls',
}

const call = (id: string): ToolCallItem => ({
  id,
  kind: EToolKind.Shell,
  state: EToolState.Done,
  label: 'ls',
  work: WORK_COMMAND,
})

const user = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.User,
  id,
  text: 'go',
  at: at(second),
})

const tools = (id: string, second: number, calls: ToolCallItem[]): TranscriptItem => ({
  kind: ETranscriptKind.Tools,
  id,
  calls,
  at: at(second),
})

const reply = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.Agent,
  id,
  text: 'done',
  streaming: false,
  at: at(second),
})

const shellEnded = (args: { id: string; second: number; failed?: boolean }): TranscriptItem => ({
  kind: ETranscriptKind.Notice,
  id: args.id,
  title: 'Background shell `ls` completed (exit code 0)',
  body: '',
  tone: args.failed === true ? ENoticeTone.Failed : ENoticeTone.Ok,
  ...(args.failed === true ? {} : { shellEnded: true as const }),
  at: at(args.second),
})

const NO_SHELLS: SpawnFeed['shells'] = { docked: [], landed: new Map() }

const turnRunOf = (args: {
  items: TranscriptItem[]
  shells?: SpawnFeed['shells']
}): BackgroundRun | undefined => {
  const turns = turnsOf({ items: args.items, working: false })
  const rows = feedRowsOf({
    turns,
    feed: {
      docked: [],
      landedIds: new Set(),
      spawns: [],
      shells: args.shells ?? NO_SHELLS,
    },
  })
  return backgroundFeedRunsOf({ rows, answers: new Set(['reply']), running: false }).at(-1)
}

const runsOfItems = (args: {
  items: TranscriptItem[]
  shells?: SpawnFeed['shells']
}): BackgroundRun[] => {
  const turns = turnsOf({ items: args.items, working: false })
  const rows = feedRowsOf({
    turns,
    feed: {
      docked: [],
      landedIds: new Set(),
      spawns: [],
      shells: args.shells ?? NO_SHELLS,
    },
  })
  return backgroundFeedRunsOf({ rows, answers: new Set(['reply']), running: false })
}

const foldedOf = (runs: BackgroundRun[], index: number) => {
  const run = runs[index]
  return run === undefined ? null : foldedRunOf(run)
}

const noticeIdsOf = (run: BackgroundRun | undefined): string[] =>
  (run?.rows ?? []).flatMap((row) =>
    row.kind === 'turn' && row.turn.kind === ETurnKind.Notice ? [row.turn.id] : [],
  )

const shellCommandsOf = (run: BackgroundRun | undefined): (string | undefined)[] =>
  (run?.cards ?? []).map((member) => (member.kind === 'shell' ? member.item.command : undefined))

const twoCleanShells: TranscriptItem[] = [
  user('u1', 0),
  tools('run-a', 1, [call('c1'), call('c2')]),
  shellEnded({ id: 'n1', second: 9 }),
  shellEnded({ id: 'n2', second: 9 }),
  reply('reply', 20),
]

describe('a turn that finished two background shells cleanly', () => {
  it('draws no card, because a clean ending is an ordinary command', () => {
    expect(turnRunOf({ items: twoCleanShells })?.cards).toEqual([])
  })

  it('folds the run behind the reply', () => {
    const run = turnRunOf({ items: twoCleanShells })
    const folded = run === undefined ? null : foldedRunOf(run)

    expect(folded).not.toBeNull()
    expect(folded?.fold.answer?.segment.id).toBe('reply')
  })

  it('hides both ending rows while the fold is closed', () => {
    expect(turnRunOf({ items: twoCleanShells })?.fold?.rows).toEqual([])
  })

  it('keeps both ending rows, in order, in the run the expanded fold shows', () => {
    expect(noticeIdsOf(turnRunOf({ items: twoCleanShells }))).toEqual(['n1', 'n2'])
  })
})

describe('a turn that failed one background shell and finished another', () => {
  const failedShell = {
    id: 'sh_bad',
    command: 'bun run lint',
    tone: EShellTone.Failed,
    at: at(1),
    endedAt: at(9),
  } as const

  const run = () =>
    turnRunOf({
      items: [
        user('u1', 0),
        tools('run-a', 1, [call('c1')]),
        shellEnded({ id: 'n1', second: 9 }),
        shellEnded({ id: 'n2', second: 9, failed: true }),
        reply('reply', 20),
      ],
      shells: { docked: [], landed: new Map([['n2', failedShell]]) },
    })

  it('draws a card holding only the failed shell', () => {
    expect(shellCommandsOf(run())).toEqual(['bun run lint'])
  })

  it('folds the successful shell away with the work instead of drawing it', () => {
    expect(noticeIdsOf(run())).toEqual(['n1'])
    expect(run()?.fold?.rows).toEqual([])
  })

  it('keeps the work segments in the fold body', () => {
    expect(run()?.fold?.body.map((placed) => placed.segment.kind)).toEqual(['work'])
  })
})

describe('a clean ending that outlived the reply', () => {
  const items: TranscriptItem[] = [
    user('u1', 0),
    tools('run-a', 1, [call('c1')]),
    reply('reply', 20),
    shellEnded({ id: 'late', second: 30 }),
  ]

  it('joins the answered run instead of starting one below the reply', () => {
    const runs = runsOfItems({ items })
    expect(runs.map((run) => run.id)).toEqual(['u1', 'turn:u1'])
    expect(noticeIdsOf(runs.at(-1))).toEqual(['late'])
  })

  it('hides the late ending while the fold is closed', () => {
    expect(foldedOf(runsOfItems({ items }), 1)?.fold.rows).toEqual([])
  })

  it('keeps the late ending once, after the reply, in the run the open fold shows', () => {
    const folded = foldedOf(runsOfItems({ items }), 1)

    expect(folded?.fold.answer?.segment.id).toBe('reply')
    expect(folded?.fold.span.durationMs).toBe(20000)
  })

  it('folds a late ending that follows a reply with no work', () => {
    const runs = runsOfItems({
      items: [user('u1', 0), reply('reply', 20), shellEnded({ id: 'late', second: 30 })],
    })

    expect(runs).toHaveLength(2)
    expect(foldedOf(runs, 1)).not.toBeNull()
    expect(foldedOf(runs, 1)?.rows.some(absorbsShellEnding)).toBe(true)
  })

  it('leaves an ending after an operator message to the run that follows', () => {
    const runs = runsOfItems({
      items: [
        user('u1', 0),
        tools('run-a', 1, [call('c1')]),
        reply('reply', 20),
        user('u2', 25),
        shellEnded({ id: 'late', second: 30 }),
      ],
    })

    expect(runs.map(noticeIdsOf)).toEqual([[], [], [], ['late']])
    expect(foldedOf(runs, 3)).toBeNull()
  })
})

describe('a live turn that killed a background shell mid-turn', () => {
  const items: TranscriptItem[] = [
    user('u1', 0),
    tools('t1', 1, [call('c1')]),
    reply('m1', 2),
    tools('t2', 3, [call('c2')]),
    shellEnded({ id: 'killed', second: 4 }),
    tools('t3', 5, [call('c3')]),
    reply('m2', 6),
    tools('t4', 7, [call('c4')]),
  ]

  const liveRunsOf = () => {
    const turns = turnsOf({ items, working: true })
    const rows = feedRowsOf({
      turns,
      feed: { docked: [], landedIds: new Set(), spawns: [], shells: NO_SHELLS },
    })
    return backgroundFeedRunsOf({ rows, answers: new Set(), running: true })
  }

  it('keeps the shell-ending notice inside the still-running run', () => {
    const run = liveRunsOf().at(-1)

    expect(run?.running).toBe(true)
    expect(run?.rows.some(absorbsShellEnding)).toBe(true)
  })

  it('does not fold the live turn, so the normal turn rendering draws it', () => {
    expect(liveRunsOf().at(-1)?.fold).toBeNull()
  })

  it('folds the same rows once the turn has ended', () => {
    const turns = turnsOf({ items, working: false })
    const rows = feedRowsOf({
      turns,
      feed: { docked: [], landedIds: new Set(), spawns: [], shells: NO_SHELLS },
    })
    const runs = backgroundFeedRunsOf({ rows, answers: new Set(), running: false })

    expect(foldedOf(runs, runs.length - 1)).not.toBeNull()
  })
})

describe('a background shell that is still running', () => {
  it('docks it below the reply', () => {
    const running = {
      id: 'sh_watch',
      command: 'bun run watch',
      tone: EShellTone.Running,
      at: at(1),
    } as const
    const turns = turnsOf({ items: [user('u1', 0), reply('reply', 2)], working: false })
    const rows = feedRowsOf({
      turns,
      feed: {
        docked: [],
        landedIds: new Set(),
        spawns: [],
        shells: { docked: [running], landed: new Map() },
      },
    })

    expect(rows.at(-1)?.id).toBe('spawn-dock')
  })
})
