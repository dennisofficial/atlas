import { GENESIS_HASH } from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'

import type { ThreadTx } from '../thread-port'
import { commitAppendIn, openAppendIn } from './postgres-append'
import { queuedThreadIdsIn } from './postgres-checkpoints'
import { readDigestViewsIn } from './postgres-digest-views'
import { toThreadRow } from './postgres-rows'
import {
  insertEventsIn,
  readEventCursorIn,
  readEventsByBytesIn,
  readEventsIn,
  readOpenCallSeqsIn,
  readThreadWithClockIn,
  writeThreadHeadIn,
} from './postgres-threads'
import { readSessionViewIn, readSessionViewsIn, writeSessionViewIn } from './postgres-views'

const threadRowOf = (params: {
  threadId: string
  sessionId: string
  visibility: string
  at: string
}) => ({
  id: params.threadId,
  sessionId: params.sessionId,
  headSeq: 0,
  headHash: GENESIS_HASH,
  visibility: params.visibility,
  createdAt: new Date(params.at),
})

export const threadTxOf = (tx: Tx): ThreadTx & Required<Pick<ThreadTx, 'readEventsByBytes'>> => ({
  async createThread(params) {
    await tx.orm.public.Thread.create(threadRowOf(params))
  },
  async ensureThread(params) {
    await tx.orm.public.Thread.createAndCount([threadRowOf(params)], { onConflict: 'skip' })
  },
  async openAppend(threadId) {
    return openAppendIn({ tx, threadId })
  },
  async commitAppend(params) {
    return commitAppendIn({ tx, ...params })
  },
  async lockThread(threadId) {
    const row = await tx.orm.public.Thread.where({ id: threadId }).forNoKeyUpdate().first()
    return row === null ? undefined : toThreadRow(row)
  },
  async readThread(threadId) {
    const row = await tx.orm.public.Thread.first({ id: threadId })
    return row === null ? undefined : toThreadRow(row)
  },
  async readThreadWithClock(threadId) {
    return readThreadWithClockIn({ tx, threadId })
  },
  async readThreads(threadIds) {
    if (threadIds.length === 0) return []
    const rows = await tx.orm.public.Thread.where((thread) => thread.id.in([...threadIds])).all()
    return rows.map(toThreadRow)
  },
  async writeThreadHead(params) {
    return writeThreadHeadIn({ tx, ...params })
  },
  async insertEvents(rows) {
    await insertEventsIn({ tx, rows })
  },
  async readEventCursor(params) {
    return readEventCursorIn({ tx, ...params })
  },
  async readOpenCallSeqs(params) {
    return readOpenCallSeqsIn({ tx, ...params })
  },
  async readEventsByBytes(params) {
    return readEventsByBytesIn({ tx, ...params })
  },
  async readEvents(params) {
    return readEventsIn({ tx, ...params })
  },
  async readSessionView(sessionId) {
    return readSessionViewIn({ tx, sessionId })
  },
  async readSessionViews(sessionIds) {
    return readSessionViewsIn({ tx, sessionIds })
  },
  async readDigestViews(params) {
    return readDigestViewsIn({ tx, ...params })
  },
  async writeSessionView(row) {
    await writeSessionViewIn({ tx, row })
  },
  async queuedThreadIds(params) {
    return queuedThreadIdsIn({ tx, ...params })
  },
})
