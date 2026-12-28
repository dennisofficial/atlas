import { ESessionStatus } from '@dltech/atlas-core'
import type { SessionViewOutput } from '@dltech/atlas-protocol'

export const sessionViewFixture = {
  at: 413,
  status: { state: ESessionStatus.Thinking, lease: { epoch: 1, holderHostId: 7, live: true } },
  context: null,
  spend: {
    rows: [],
    tally: {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      uncachedInputTokens: 0,
      costUsd: null,
    },
  },
  compute: { costUsd: null, running: false, tick: null },
  checkouts: { repos: [], primary: null },
  pullRequests: [],
  subscriptions: [],
  mcpTasks: [],
  pluginViews: {},
} satisfies SessionViewOutput
