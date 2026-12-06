import { describe, expect, it } from 'bun:test'

import { ESessionStatus as CoreStatus, podPowerOf } from '@dltech/atlas-core'
import { ESessionDisplay } from '@dltech/atlas-client/stream'
import {
  EChecksSummary,
  EPullRequestGlyph,
  EPullRequestStateWord,
  EPullRequestTone,
  pullRequestDisplayOf,
} from '@dltech/atlas-plugin-github/core'
import { ESandboxStatus, type SessionSummary } from '@dltech/atlas-protocol'

import { EWorkKind, NO_PROJECT_NAME, partitionSessions, type SessionWork } from '../session-groups'

const NOW = Date.parse('2026-11-03T20:00:00.000Z')
const hoursAgo = (hours: number): string => new Date(NOW - hours * 3_600_000).toISOString()

const projects = [
  { id: 'neo', name: 'comp-neo', createdAt: hoursAgo(500), photoUrl: null },
  {
    id: 'atlas',
    name: 'atlas',
    createdAt: hoursAgo(900),
    photoUrl: 'https://photos.test/atlas.webp',
  },
  { id: 'rcp', name: 'RCP', createdAt: hoursAgo(100), photoUrl: null },
]

const summaryOf = (overrides: Partial<SessionSummary> & { sessionId: string }): SessionSummary => ({
  projectId: 'atlas',
  title: null,
  naming: false,
  mainThreadId: 'thr',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: hoursAgo(100),
  updatedAt: hoursAgo(1),
  archivedAt: null,
  ...overrides,
})

const entriesOf = (partition: ReturnType<typeof partitionSessions>) =>
  partition.groups.flatMap((group) => group.sessions)

describe('partitionSessions', () => {
  it('orders projects as the API lists them and sessions oldest-created first', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'late', createdAt: hoursAgo(5) }),
        summaryOf({ sessionId: 'early', createdAt: hoursAgo(50) }),
        summaryOf({ sessionId: 'neo', projectId: 'neo' }),
      ],
    })
    expect(partition.groups.map((group) => group.name)).toEqual(['comp-neo', 'atlas'])
    expect(partition.groups[1]?.sessions.map((session) => session.id)).toEqual(['early', 'late'])
    expect(partition.groups[0]?.sessions.map((session) => session.id)).toEqual(['neo'])
    expect(partition.groups[1]?.photoUrl).toBe('https://photos.test/atlas.webp')
  })

  it('hides a project with no active sessions, however new or recently archived', () => {
    const partition = partitionSessions({
      projects: [
        ...projects,
        { id: 'fresh', name: 'fresh', createdAt: hoursAgo(1), photoUrl: null },
      ],
      sessions: [summaryOf({ sessionId: 'done', projectId: 'neo', archivedAt: hoursAgo(0.1) })],
    })
    expect(partition.groups).toEqual([])
    expect(partition.archived.map((group) => group.name)).toEqual(['comp-neo'])
  })

  it('shows an old project while it holds an active session', () => {
    const partition = partitionSessions({
      projects,
      sessions: [summaryOf({ sessionId: 'moved', projectId: 'rcp' })],
    })
    expect(partition.groups.map((group) => group.name)).toEqual(['RCP'])
  })

  it('shows a No project group only when it has sessions', () => {
    const empty = partitionSessions({ projects, sessions: [] })
    expect(empty.groups.some((group) => group.projectId === null)).toBe(false)
    const loose = partitionSessions({
      projects,
      sessions: [summaryOf({ sessionId: 'loose', projectId: null })],
    })
    expect(loose.groups.at(-1)).toMatchObject({ name: NO_PROJECT_NAME, projectId: null })
  })

  it('files a session of a deleted project nowhere', () => {
    const partition = partitionSessions({
      projects,
      sessions: [summaryOf({ sessionId: 'gone', projectId: 'deleted' })],
    })
    expect(entriesOf(partition)).toEqual([])
  })

  it('marks a session unread until its read cursor reaches the last assistant seq', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'unread', lastAssistantSeq: 6, readSeq: 5 }),
        summaryOf({ sessionId: 'read', lastAssistantSeq: 6, readSeq: 6 }),
        summaryOf({
          sessionId: 'working',
          lastAssistantSeq: 6,
          status: { state: CoreStatus.Thinking },
        }),
      ],
    })
    const entries = entriesOf(partition)
    expect(entries.find((entry) => entry.id === 'unread')?.unread).toBe(true)
    expect(entries.find((entry) => entry.id === 'read')?.unread).toBe(false)
    expect(entries.find((entry) => entry.id === 'working')?.unread).toBe(false)
  })

  it('counts unread sessions per project, children under their root, archived ones left out', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'root', lastAssistantSeq: 2, readSeq: 2 }),
        summaryOf({
          sessionId: 'child',
          projectId: 'neo',
          spawnedBy: 'root',
          lastAssistantSeq: 3,
          readSeq: 1,
        }),
        summaryOf({ sessionId: 'loud', projectId: 'neo', lastAssistantSeq: 3, readSeq: 1 }),
        summaryOf({
          sessionId: 'shelved',
          projectId: 'neo',
          lastAssistantSeq: 3,
          readSeq: 1,
          archivedAt: hoursAgo(1),
        }),
        summaryOf({ sessionId: 'quiet', projectId: 'rcp', lastAssistantSeq: 3, readSeq: 3 }),
      ],
    })
    const unreadOf = (name: string) => partition.groups.find((group) => group.name === name)?.unread
    expect(unreadOf('atlas')).toBe(1)
    expect(unreadOf('comp-neo')).toBe(1)
    expect(unreadOf('RCP')).toBe(0)
  })

  it('marks a session a routine produced, and only that session', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'scheduled', routineId: 'rte-1' }),
        summaryOf({ sessionId: 'manual', routineId: null }),
        summaryOf({ sessionId: 'legacy' }),
      ],
    })
    const routineOf = (id: string) => entriesOf(partition).find((entry) => entry.id === id)?.routine
    expect(routineOf('scheduled')).toBe(true)
    expect(routineOf('manual')).toBe(false)
    expect(routineOf('legacy')).toBe(false)
  })

  it('keeps a session that spawned itself as a peer at the top level', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'main' }),
        summaryOf({ sessionId: 'peer', spawnedBy: 'main', nested: false }),
      ],
    })
    expect(entriesOf(partition).map((entry) => entry.id)).toEqual(['main', 'peer'])
  })

  it('nests a teammate under the session that spawned it', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'main' }),
        summaryOf({ sessionId: 'mate', spawnedBy: 'main', nested: true }),
        summaryOf({ sessionId: 'helper', spawnedBy: 'mate', nested: true }),
      ],
    })
    const roots = entriesOf(partition)
    expect(roots.map((entry) => entry.id)).toEqual(['main'])
    expect(roots[0]?.children.map((entry) => entry.id)).toEqual(['mate'])
    expect(roots[0]?.children[0]?.children.map((entry) => entry.id)).toEqual(['helper'])
  })

  it('keeps a teammate whose spawner is archived or missing', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'archived-main', archivedAt: hoursAgo(2) }),
        summaryOf({ sessionId: 'mate', spawnedBy: 'archived-main', nested: true }),
        summaryOf({ sessionId: 'orphan', spawnedBy: 'vanished', nested: true }),
      ],
    })
    expect(entriesOf(partition).map((entry) => entry.id)).toEqual(['mate', 'orphan'])
    expect(partition.archived[0]?.sessions.map((entry) => entry.id)).toEqual(['archived-main'])
  })

  it('keeps an old session in its project and files archived sessions per project', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'stale', updatedAt: hoursAgo(100) }),
        summaryOf({ sessionId: 'kept' }),
        summaryOf({ sessionId: 'gone', projectId: 'neo', archivedAt: hoursAgo(1) }),
      ],
    })
    expect(partition.archived.map((group) => group.name)).toEqual(['comp-neo'])
    expect(partition.groups[0]?.sessions.map((session) => session.id)).toEqual(['stale', 'kept'])
  })

  it('keeps the checks and the mergeability of a session pull request for the row chip', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({
          sessionId: 'pr',
          pullRequest: {
            repo: 'dennisofficial/atlas',
            number: 42,
            url: 'https://github.com/dennisofficial/atlas/pull/42',
            state: 'open',
            checks: { running: 1, passed: 2, failed: 0, expected: 1 },
            mergeable: false,
            mergeQueued: true,
          },
        }),
      ],
    })
    const work = entriesOf(partition)[0]?.work
    expect(work?.kind).toBe(EWorkKind.PullRequest)
    if (work?.kind !== EWorkKind.PullRequest) return
    expect(pullRequestDisplayOf(work.pullRequest)).toMatchObject({
      glyph: EPullRequestGlyph.Open,
      tone: EPullRequestTone.Queued,
      conflict: true,
      autoMerge: false,
      checks: { running: 1, passed: 2, failed: 0, expected: 1 },
    })
  })

  it('describes a session by its latest pull request, then its branch', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({
          sessionId: 'pr',
          pullRequest: {
            repo: 'dennisofficial/atlas',
            number: 1755,
            url: 'https://github.com/dennisofficial/atlas/pull/1755',
            state: 'merged',
            checks: null,
            mergeable: null,
          },
        }),
        summaryOf({ sessionId: 'branch', primaryBranch: 'dennis/expo' }),
        summaryOf({ sessionId: 'bare', title: '' }),
      ],
    })
    const byId = new Map(entriesOf(partition).map((entry) => [entry.id, entry]))
    const displayOf = (id: string) => {
      const work: SessionWork | undefined = byId.get(id)?.work
      return work?.kind === EWorkKind.PullRequest
        ? pullRequestDisplayOf(work.pullRequest)
        : undefined
    }
    expect(byId.get('pr')?.work).toMatchObject({
      kind: EWorkKind.PullRequest,
      pullRequest: { number: 1755, state: 'merged', checks: null },
    })
    expect(displayOf('pr')?.glyph).toBe(EPullRequestGlyph.Merged)
    expect(displayOf('pr')?.stateWord).toBe(EPullRequestStateWord.Merged)
    expect(displayOf('pr')?.checks).toBe(EChecksSummary.Unknown)
    expect(byId.get('branch')?.work).toEqual({ kind: EWorkKind.Branch, branch: 'dennis/expo' })
    expect(byId.get('bare')?.work).toEqual({ kind: EWorkKind.Branch, branch: null })
    expect(byId.get('bare')?.title).toBe('Untitled')
  })

  it('keeps the session model and branch for the details sheet', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'modeled', primaryBranch: 'dennis/expo' }),
        summaryOf({
          sessionId: 'bare',
          model: { ref: '', effort: 'high', fast: false },
          primaryBranch: null,
        }),
      ],
    })
    const byId = new Map(entriesOf(partition).map((entry) => [entry.id, entry]))
    expect(byId.get('modeled')?.model).toBe('anthropic/claude-opus-5-5')
    expect(byId.get('modeled')?.branch).toBe('dennis/expo')
    expect(byId.get('bare')?.model).toBeNull()
    expect(byId.get('bare')?.branch).toBeNull()
  })

  it('keeps the raw name apart from the display title', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'named', title: 'Fix login' }),
        summaryOf({ sessionId: 'unnamed', title: null }),
        summaryOf({ sessionId: 'literal', title: 'Untitled' }),
      ],
    })
    const byId = new Map(entriesOf(partition).map((entry) => [entry.id, entry]))
    expect(byId.get('named')?.name).toBe('Fix login')
    expect(byId.get('unnamed')?.name).toBeNull()
    expect(byId.get('unnamed')?.title).toBe('Untitled')
    expect(byId.get('literal')?.name).toBe('Untitled')
  })
})

describe('session display', () => {
  const displayOf = (overrides: Partial<SessionSummary>) =>
    entriesOf(
      partitionSessions({
        projects,
        sessions: [summaryOf({ sessionId: 's', ...overrides })],
      }),
    )[0]?.status

  it('maps every session state to one display', () => {
    expect(displayOf({ status: { state: CoreStatus.Thinking } })).toBe(ESessionDisplay.Working)
    expect(displayOf({ status: { state: CoreStatus.WaitingForOperator } })).toBe(
      ESessionDisplay.WaitingForYou,
    )
    expect(displayOf({ status: { state: CoreStatus.SetupFailed } })).toBe(
      ESessionDisplay.StartFailed,
    )
    expect(displayOf({ status: { state: CoreStatus.Failed } })).toBe(ESessionDisplay.Failed)
    expect(displayOf({})).toBeUndefined()
  })

  it('lets the pod phase override an idle session', () => {
    const idled = { status: { state: CoreStatus.Idle } }
    const powerOf = (sandboxStatus: ESandboxStatus) =>
      podPowerOf({
        sandboxStatus,
        sandboxStatusAt: hoursAgo(1),
        sandboxStatusReason: null,
        parkError: null,
      })
    expect(displayOf({ ...idled, power: powerOf(ESandboxStatus.Sleeping) })).toBe(
      ESessionDisplay.Parked,
    )
    expect(displayOf({ ...idled, power: powerOf(ESandboxStatus.Waking) })).toBe(
      ESessionDisplay.Starting,
    )
    expect(displayOf({ ...idled, power: powerOf(ESandboxStatus.Failed) })).toBe(
      ESessionDisplay.PodFailed,
    )
  })
})
