import { describe, expect, it } from 'bun:test'

import type { SubscriptionRow } from '../src/port'
import { subscriptionOf } from '../src/subscription-rows'

const SHA = 'a'.repeat(40)
const COMMITTED_MS = Date.parse('2026-11-30T10:00:00.000Z')

const rowOf = (branch: string): SubscriptionRow => ({
  subscriptionId: 'sub_1',
  userId: 'usr_1',
  repoFullName: 'acme/atlas',
  branch,
  threadId: 'thr_1',
  sessionId: 'ses_1',
  provider: 'github.workflow-run',
  kind: 'workflow-run',
  prNumber: null,
  target: null,
  label: '',
  createdBy: 'agent',
  events: [],
  expiresAt: null,
  deadline: null,
  createdAt: '2026-11-30T10:00:00.000Z',
})

describe('a workflow-run row without a stored target', () => {
  it('reads a commit-pinned selector back with its branch, sha and commit time', () => {
    expect(
      subscriptionOf(rowOf(`#workflow:deploy.yml@release/2.0@${SHA}@${COMMITTED_MS}`)).target,
    ).toEqual({
      kind: 'selector',
      repo: 'github.com/acme/atlas',
      workflow: 'deploy.yml',
      branch: 'release/2.0',
      sha: SHA,
      committedAt: '2026-11-30T10:00:00.000Z',
    })
  })

  it('reads a legacy selector without a commit', () => {
    expect(subscriptionOf(rowOf('#workflow:deploy.yml@main')).target).toEqual({
      kind: 'selector',
      repo: 'github.com/acme/atlas',
      workflow: 'deploy.yml',
      branch: 'main',
    })
  })
})
