import {
  pullRequestRowOf,
  type PullRequestEntry,
  type PullRequestRow,
} from '@dltech/atlas-session-details'
import type { PrStateWire, WireThread } from '@dltech/atlas-wire/web'

import { pullRequestEntriesOf } from './pull-request-entries'

export type PullRequestList = {
  entries: PullRequestEntry[]
  rows: PullRequestRow[]
}

export function pullRequestListOf(args: {
  thread: WireThread | undefined
  states: readonly PrStateWire[]
}): PullRequestList {
  if (args.thread === undefined) return { entries: [], rows: [] }
  const entries = pullRequestEntriesOf({ thread: args.thread, states: args.states })
  return { entries, rows: entries.map(pullRequestRowOf) }
}
