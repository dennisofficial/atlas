import { describe, expect, test } from 'bun:test'
import {
  EPodPowerPhase,
  EPublisher,
  ESessionStatus,
  ETurnEndedBy,
  ETurnOutcome,
} from '@dltech/atlas-core'

import {
  ECredentialSource,
  ESandboxStatus,
  EWithdrawRefusal,
  type RoutineRunRow,
  routineRunRowSchema,
  routineSchema,
  sessionModelChoiceOf,
  sessionStatusOutputSchema,
  sessionSummarySchema,
  sessionViewOutputSchema,
  sessionWithdrawOutputSchema,
  type SessionStatusOutput,
  type SessionViewOutput,
} from '../api'

const AT = '2026-12-18T12:00:00.000Z'
const lease = { epoch: 3, holderHostId: 7, live: true }
const sandbox = { status: ESandboxStatus.Sleeping, at: AT, reason: 'idle' }
const power = { phase: EPodPowerPhase.Asleep, since: AT }
const checks = { running: 1, passed: 4, failed: 0, expected: 5 }

const summary = {
  sessionId: 's-1',
  projectId: 'p-1',
  title: 'Split the api',
  naming: false,
  mainThreadId: 't-1',
  createdAt: AT,
  updatedAt: AT,
  archivedAt: null,
  lastTurn: { seq: 9, outcome: ETurnOutcome.Completed, by: ETurnEndedBy.Agent, at: AT },
  model: sessionModelChoiceOf({
    modelRef: 'anthropic/claude',
    modelEffort: 'high',
    modelFast: true,
  }),
  status: { state: ESessionStatus.Queued, since: AT },
  pullRequest: {
    repo: 'o/r',
    number: 12,
    url: 'https://github.com/o/r/pull/12',
    state: 'open',
    checks,
    mergeable: true,
  },
  sandbox,
  power,
}

const status: SessionStatusOutput = {
  state: ESessionStatus.Thinking,
  lease,
  sandbox,
  credentialSource: ECredentialSource.Platform,
  queued: [{ inboxId: 2, text: 'next', postedAt: AT }],
  pod: {
    shape: { vcpus: 2, memoryGb: null },
    desiredShape: { vcpus: 4, memoryGb: 8 },
    phase: 'resizing',
    power,
    sizing: {
      cap: 8,
      offered: [{ vcpus: 2, memoryGb: 4 }],
      unavailable: [{ shape: { vcpus: 16, memoryGb: 32 }, reason: 'over cap' }],
    },
  },
}

const view: SessionViewOutput = {
  at: 1,
  status,
  context: { used: 10, window: 200, measuredThroughSeq: 4, breakdown: [{ label: 'x', tokens: 3 }] },
  spend: {
    rows: [
      {
        providerId: 'anthropic',
        modelId: 'claude',
        inputTokens: 1,
        outputTokens: 2,
        cacheReadTokens: 3,
        cacheWriteTokens: 4,
        unpricedTokens: {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      },
    ],
    tally: {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 3,
      cacheWriteTokens: 4,
      uncachedInputTokens: -1,
      costUsd: null,
    },
  },
  compute: { costUsd: 0.5, running: true, tick: { at: 2, rateUsdPerHour: 0.1 } },
  checkouts: {
    repos: [
      {
        repo: 'o/r',
        base: 'main',
        head: 'abc',
        branches: [{ name: 'b', sha: 'abc', worktreePath: null }],
      },
    ],
    primary: { repo: 'o/r', branch: 'b' },
  },
  pullRequests: [
    {
      repo: 'o/r',
      number: 12,
      url: 'https://github.com/o/r/pull/12',
      branch: 'b',
      state: {
        title: 'T',
        state: 'open',
        headSha: 'abc',
        checks,
        mergeable: null,
        updatedAt: AT,
      },
    },
  ],
  subscriptions: [],
  mcpTasks: [],
  pluginViews: { crew: { open: 1 } },
}

const routine = {
  routineId: 'r-1',
  projectId: 'p-1',
  name: 'Audit',
  prompt: 'Check',
  cron: '0 7 * * *',
  timezone: 'America/New_York',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: AT,
  lastRunAt: null,
  lastSessionId: null,
  createdAt: AT,
  updatedAt: AT,
}

describe('session API outputs', () => {
  test('a full session row round-trips', () => {
    expect(sessionSummarySchema.parse(summary)).toEqual(summary)
  })

  test('a full status with pod sizing round-trips', () => {
    expect(sessionStatusOutputSchema.parse(status)).toEqual(status)
  })

  test('a full session view round-trips', () => {
    expect(sessionViewOutputSchema.parse(view)).toEqual(view)
  })

  test('the status refuses an unknown pod phase and sandbox status', () => {
    const badPhase = { ...status, pod: { ...status.pod, phase: 'idle' } }

    const badSandbox = { ...status, sandbox: { ...sandbox, status: 'paused' } }
    expect(sessionStatusOutputSchema.safeParse(badPhase).success).toBe(false)
    expect(sessionStatusOutputSchema.safeParse(badSandbox).success).toBe(false)
  })

  test('the view parses without mcpTasks, as an api one release behind sends it', () => {
    const { mcpTasks: _omitted, ...older } = view
    expect(sessionViewOutputSchema.parse(older)).toEqual(older)
  })

  test('the view refuses a key outside the contract', () => {
    expect(sessionViewOutputSchema.safeParse({ ...view, extra: 1 }).success).toBe(false)
  })

  test('a withdraw answers ok or one of its refusals', () => {
    const refused = { ok: false, reason: EWithdrawRefusal.AlreadyConsumed }
    expect(sessionWithdrawOutputSchema.parse(refused)).toEqual(refused)
    expect(sessionWithdrawOutputSchema.safeParse({ ok: false, reason: 'gone' }).success).toBe(false)
  })
})

describe('routine API outputs', () => {
  test('a routine and its run row round-trip', () => {
    const run: RoutineRunRow = {
      runId: 'u-1',
      scheduledFor: AT,
      outcome: 'skipped-busy',
      reason: null,
      sessionId: null,
      at: AT,
    }
    expect(routineSchema.parse(routine)).toEqual(routine)
    expect(routineRunRowSchema.parse(run)).toEqual(run)
    expect(routineRunRowSchema.safeParse({ ...run, outcome: 'queued' }).success).toBe(false)
  })
})
