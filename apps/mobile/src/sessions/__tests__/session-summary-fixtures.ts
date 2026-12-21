import type { SessionSummary } from '@dltech/atlas-protocol'

import type { partitionSessions } from '../session-groups'

const NOW = Date.parse('2026-11-03T20:00:00.000Z')

export const hoursAgo = (hours: number): string => new Date(NOW - hours * 3_600_000).toISOString()

export const projects = [
  {
    id: 'neo',
    name: 'comp-neo',
    createdAt: hoursAgo(500),
    photoUrl: null,
    repo: 'comp-ai/neo',
    additionalRepos: [],
  },
  {
    id: 'atlas',
    name: 'atlas',
    createdAt: hoursAgo(900),
    photoUrl: 'https://photos.test/atlas.webp',
    repo: 'dennisofficial/atlas',
    additionalRepos: ['dennisofficial/atlas-docs'],
  },
  {
    id: 'rcp',
    name: 'RCP',
    createdAt: hoursAgo(100),
    photoUrl: null,
    repo: null,
    additionalRepos: [],
  },
]

export const summaryOf = (
  overrides: Partial<SessionSummary> & { sessionId: string },
): SessionSummary => ({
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

export const entriesOf = (partition: ReturnType<typeof partitionSessions>) =>
  partition.groups.flatMap((group) => group.sessions)
