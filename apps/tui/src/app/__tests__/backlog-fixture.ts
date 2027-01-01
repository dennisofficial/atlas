import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary, BacklogItemView, BacklogReadOutput } from '@dltech/atlas-protocol'

export const backlogItemFixture = (patch: Partial<BacklogItemView>): BacklogItemView => ({
  projectId: 'project-one',
  number: 1,
  title: 'Fix the flaky handoff spec',
  routineId: null,
  routineName: null,
  problem: 'The spec fails one run in ten.',
  evidence: 'Run 4012 timed out.',
  report: '',
  position: 1,
  state: EBacklogState.Found,
  reason: null,
  basis: null,
  sessionId: null,
  holderTitle: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  area: [],
  pullRequest: null,
  decision: null,
  sessions: { found: null, asked: null, worked: null },
  createdAt: '2027-01-01T08:00:00.000Z',
  updatedAt: '2027-01-01T08:00:00.000Z',
  closedAt: null,
  ...patch,
})

export const backlogSummaryFixture = (item: BacklogItemView): BacklogItemSummary => {
  const { problem: _problem, evidence: _evidence, report: _report, ...summary } = item
  return summary
}

export const backlogReadFixture = (patch: Partial<BacklogReadOutput>): BacklogReadOutput => ({
  item: backlogItemFixture({}),
  entries: [],
  ...patch,
})
