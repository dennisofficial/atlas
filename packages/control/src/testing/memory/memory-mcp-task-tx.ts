import type { McpTaskTx } from '../../mcp-task-port'
import {
  answerMcpTaskLinkIn,
  claimMcpTasksIn,
  endMcpTaskIn,
  endSessionMcpTasksIn,
  findOpenMcpTaskIn,
  insertMcpTaskIn,
  nextMcpTaskPollAtIn,
  readMcpTaskIn,
  readSessionMcpTasksIn,
  releaseMcpTasksIn,
  requestMcpTaskCancelIn,
  updateMcpTaskIn,
} from './memory-mcp-tasks'
import type { MemoryTxScope } from './memory-tx-scope'

export const mcpTaskTxOf = (scope: MemoryTxScope): McpTaskTx => ({
  async findOpenMcpTask(params) {
    return findOpenMcpTaskIn({ scope, ...params })
  },
  async insertMcpTask(row) {
    return insertMcpTaskIn({ scope, row })
  },
  async readMcpTask(params) {
    return readMcpTaskIn({ scope, ...params })
  },
  async readSessionMcpTasks(sessionId) {
    return readSessionMcpTasksIn({ scope, sessionId })
  },
  async claimMcpTasks(params) {
    return claimMcpTasksIn({ scope, ...params })
  },
  async updateMcpTask(update) {
    return updateMcpTaskIn({ scope, update })
  },
  async endMcpTask(params) {
    return endMcpTaskIn({ scope, ...params })
  },
  async endSessionMcpTasks(params) {
    return endSessionMcpTasksIn({ scope, ...params })
  },
  async releaseMcpTasks(owner) {
    releaseMcpTasksIn({ scope, owner })
  },
  async requestMcpTaskCancel(params) {
    requestMcpTaskCancelIn({ scope, ...params })
  },
  async answerMcpTaskLink(params) {
    answerMcpTaskLinkIn({ scope, ...params })
  },
  async nextMcpTaskPollAt(now) {
    return nextMcpTaskPollAtIn({ scope, now })
  },
})
