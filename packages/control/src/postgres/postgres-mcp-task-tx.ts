import type { Tx } from '@dltech/atlas-db'

import type { McpTaskTx } from '../mcp-task-port'
import {
  answerMcpTaskLinkIn,
  claimMcpTasksIn,
  endMcpTaskIn,
  endSessionMcpTasksIn,
  findOpenMcpTaskIn,
  insertMcpTaskIn,
  nextMcpTaskPollAtIn,
  lockMcpTaskIn,
  readSessionMcpTasksIn,
  releaseMcpTasksIn,
  requestMcpTaskCancelIn,
  updateMcpTaskIn,
} from './postgres-mcp-tasks'

export const mcpTaskTxOf = (tx: Tx): McpTaskTx => ({
  async findOpenMcpTask(params) {
    return findOpenMcpTaskIn({ tx, ...params })
  },
  async insertMcpTask(row) {
    return insertMcpTaskIn({ tx, row })
  },
  async lockMcpTask(params) {
    return lockMcpTaskIn({ tx, ...params })
  },
  async readSessionMcpTasks(sessionId) {
    return readSessionMcpTasksIn({ tx, sessionId })
  },
  async claimMcpTasks(params) {
    return claimMcpTasksIn({ tx, ...params })
  },
  async updateMcpTask(update) {
    return updateMcpTaskIn({ tx, update })
  },
  async endMcpTask(params) {
    return endMcpTaskIn({ tx, ...params })
  },
  async endSessionMcpTasks(params) {
    return endSessionMcpTasksIn({ tx, ...params })
  },
  async releaseMcpTasks(owner) {
    await releaseMcpTasksIn({ tx, owner })
  },
  async requestMcpTaskCancel(params) {
    await requestMcpTaskCancelIn({ tx, ...params })
  },
  async answerMcpTaskLink(params) {
    await answerMcpTaskLinkIn({ tx, ...params })
  },
  async nextMcpTaskPollAt(now) {
    return nextMcpTaskPollAtIn({ tx, now })
  },
})
