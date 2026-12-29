import { EMcpTaskStatus, mcpTaskLinkAnswerOf, messageOf } from '@dltech/atlas-core'
import { MCP_TASK_CHECK_TIMEOUT_MS, modernAnswerOf } from '@dltech/atlas-plugin-mcp/pod'

import { warnOf, writeOf, type Check } from './check-write'

export const sendLinkAnswersOf = async (check: Check): Promise<void> => {
  const { task } = check
  if (task.status !== EMcpTaskStatus.InputRequired) return
  const answers = task.links.flatMap(({ key }) => {
    const answer = mcpTaskLinkAnswerOf({ key, answers: task.linkAnswers })
    return answer === undefined || answer.sent ? [] : [answer]
  })
  if (answers.length === 0) return
  try {
    await modernAnswerOf({
      server: task.server,
      url: task.serverUrl,
      headers: check.headers,
      token: check.token,
      discover: task.discover ?? undefined,
      taskId: task.serverTaskId,
      answers,
      timeoutMs: MCP_TASK_CHECK_TIMEOUT_MS,
    })
  } catch (error) {
    warnOf({ check, message: `answering '${task.serverTaskId}' failed: ${messageOf(error)}` })
    return
  }
  await writeOf({
    check,
    announce: false,
    update: { sentLinkKeys: answers.map((answer) => answer.key) },
  })
}

export const noticeLinkOf = async (args: { check: Check; key: string }): Promise<void> => {
  const { check } = args
  try {
    await check.deps.linkNotice?.({ task: check.task, key: args.key })
  } catch (error) {
    warnOf({ check, message: `notifying about a link failed: ${messageOf(error)}` })
  }
}
