import type { ThreadTx } from '../../port'
import { commitAppendIn, openAppendIn } from './memory-append'
import { queuedThreadIdsIn } from './memory-checkpoints'
import { readDigestViewsIn } from './memory-digest-views'
import { insertEventsIn, readEventsIn, readOpenCallSeqsIn } from './memory-events'
import {
  createThreadIn,
  ensureThreadIn,
  readThreadIn,
  readThreadsIn,
  writeThreadHeadIn,
} from './memory-threads'
import type { MemoryTxScope } from './memory-tx-scope'
import { readSessionViewIn, readSessionViewsIn, writeSessionViewIn } from './memory-views'

export const threadTxOf = ({ state, clock, presentHosts, pending }: MemoryTxScope): ThreadTx => ({
  async createThread(params) {
    createThreadIn({ state, ...params })
  },
  async ensureThread(params) {
    ensureThreadIn({ state, ...params })
  },
  async openAppend(threadId) {
    return openAppendIn({ state, threadId })
  },
  async commitAppend(params) {
    return commitAppendIn({ state, pending, ...params })
  },
  async lockThread(threadId) {
    return readThreadIn({ state, threadId })
  },
  async readThread(threadId) {
    return readThreadIn({ state, threadId })
  },
  async readThreadWithClock(threadId) {
    const thread = readThreadIn({ state, threadId })
    return thread === undefined ? undefined : { thread, now: clock() }
  },
  async readThreads(threadIds) {
    return readThreadsIn({ state, threadIds })
  },
  async writeThreadHead(params) {
    return writeThreadHeadIn({ state, ...params })
  },
  async insertEvents(rows) {
    insertEventsIn({ state, rows })
  },
  async readEventCursor(params) {
    const row = state.events.get(params.threadId)?.find((event) => event.seq === params.seq)
    return row === undefined ? undefined : { seq: row.seq, hash: row.hash }
  },
  async readOpenCallSeqs(params) {
    return readOpenCallSeqsIn({ state, ...params })
  },
  async readEvents(params) {
    return readEventsIn({ state, ...params })
  },
  async readSessionView(sessionId) {
    return readSessionViewIn({ state, sessionId })
  },
  async readSessionViews(sessionIds) {
    return readSessionViewsIn({ state, sessionIds })
  },
  async readDigestViews(params) {
    return readDigestViewsIn({ state, presentHosts, ...params })
  },
  async writeSessionView(row) {
    writeSessionViewIn({ state, row })
  },
  async queuedThreadIds(params) {
    return queuedThreadIdsIn({ state, ...params })
  },
})
