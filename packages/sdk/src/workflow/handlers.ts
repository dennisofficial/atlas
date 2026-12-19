import { resumeHook } from 'workflow/api'
import { HookNotFoundError } from 'workflow/errors'

import { laneDraftOf } from '../lanes'
import type { AgentRuntime } from '../runtime'
import type { SendInput } from '../types'
import { agentApprovalToken, agentInputToken } from './tokens'

/** Answers a parked approval. The token is derived from the thread and the call. */
export const sendAgentApproval = async (args: {
  threadId: string
  callId: string
  approved: boolean
}): Promise<void> => {
  await resumeHook(agentApprovalToken(args), { approved: args.approved, callId: args.callId })
}

/**
 * Writes an input to the runtime and wakes a run that waits on its input hook. A run that is still
 * working ignores the wake; its next step reads the input from the inbox.
 */
export const sendAgentInput = async (args: {
  runtime: AgentRuntime
  threadId: string
  input: SendInput
  idempotencyKey?: string | undefined
}): Promise<void> => {
  await args.runtime.enqueue({
    threadId: args.threadId,
    draft: laneDraftOf(args.input),
    ...(args.idempotencyKey === undefined ? {} : { idempotencyKey: args.idempotencyKey }),
  })
  try {
    await resumeHook(agentInputToken(args.threadId), {
      input: args.input,
      ...(args.idempotencyKey === undefined ? {} : { idempotencyKey: args.idempotencyKey }),
    })
  } catch (error) {
    if (!HookNotFoundError.is(error)) throw error
  }
}
