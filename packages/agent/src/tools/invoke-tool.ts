import {
  CallHandedOffError,
  CallInterruptedError,
  messageOf,
  type ActiveWorktree,
  type OnToolOutput,
  type ThreadId,
  type ThreadRequestPort,
  type ToolCall,
  type ToolDefinition,
  type ToolOutcome,
  type ToolSandboxPort,
} from '@dltech/atlas-core'
import { errorClassOf, logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { HandoffAborted } from '../loop/retry-ledger'
import { settledOrStopped, STOP_GRACE_MS } from './stop-grace'

export async function invokeTool(args: {
  definition: ToolDefinition
  call: ToolCall
  signal: AbortSignal
  idempotencyKey: string
  projectDirectory: string
  homeDirectory: string | undefined
  activeWorktree: ActiveWorktree | undefined
  threadId: ThreadId
  onOutput: OnToolOutput | undefined
  threadRequest?: ThreadRequestPort | undefined
  sandbox?: ToolSandboxPort | undefined
  logPort: LogPort | undefined
  stopGraceMs?: number | undefined
}): Promise<ToolOutcome> {
  try {
    const invoked = args.definition.invoke({
      input: args.call.input,
      signal: args.signal,
      idempotencyKey: args.idempotencyKey,
      callId: args.call.callId,
      projectDirectory: args.projectDirectory,
      homeDirectory: args.homeDirectory,
      activeWorktree: args.activeWorktree,
      threadId: args.threadId,
      onOutput: args.onOutput,
      ...(args.threadRequest === undefined ? {} : { threadRequest: args.threadRequest }),
      ...(args.sandbox === undefined ? {} : { sandbox: args.sandbox }),
    })
    return await settledOrStopped({
      name: args.call.name,
      invoked,
      signal: args.signal,
      graceMs: args.stopGraceMs ?? STOP_GRACE_MS,
    })
  } catch (error) {
    if (error instanceof CallInterruptedError) throw error
    if (error instanceof CallHandedOffError) throw new HandoffAborted()
    args.logPort?.error({
      source: 'tools.dispatch',
      message: `the ${args.call.name} tool threw`,
      threadId: args.threadId,
      data: { tool: args.call.name },
      ...logFieldsOf({ error }),
    })
    return {
      ok: false,
      reason: `the ${args.call.name} tool threw: ${messageOf(error)}`,
      spanDetail: { 'error.class': errorClassOf(error) },
    }
  }
}
