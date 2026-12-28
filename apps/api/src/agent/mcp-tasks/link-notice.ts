import type { ControlPlane, McpTaskRow } from '@dltech/atlas-control'
import { ENotifyMoment } from '@dltech/atlas-core'
import type { NotifySendPayload } from '@dltech/atlas-jobs/notify'

import type { JobsProjectDispatcher } from '../../_core/ports/job-dispatcher'
import { notifySendTaskContract } from '../../_lib/trigger/notify-send.contract'

export type McpTaskLinkNotice = (args: { task: McpTaskRow; key: string }) => Promise<void>

export const mcpTaskLinkNoticeOf =
  (args: {
    plane: Pick<ControlPlane, 'readThread'>
    dispatcher: Pick<JobsProjectDispatcher, 'dispatch'>
  }): McpTaskLinkNotice =>
  async ({ task, key }) => {
    const thread = await args.plane.readThread({ threadId: task.threadId })
    if (thread === undefined) return
    const payload: NotifySendPayload = {
      sessionId: task.sessionId,
      threadId: task.threadId,
      seq: thread.headSeq + 1,
      moment: ENotifyMoment.WaitingForYou,
    }
    await args.dispatcher.dispatch({
      task: notifySendTaskContract,
      payload,
      idempotencyKey: `notify:mcp-task-link:${task.id}:${key}`,
    })
  }
