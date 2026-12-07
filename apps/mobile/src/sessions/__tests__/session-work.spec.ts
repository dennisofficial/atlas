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

import { EWorkKind, partitionSessions, type SessionWork } from '../session-groups'
import { entriesOf, hoursAgo, projects, summaryOf } from './session-summary-fixtures'

describe('session work', () => {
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
