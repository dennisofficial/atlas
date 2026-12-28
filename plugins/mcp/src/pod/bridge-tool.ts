import {
  EToolEffect,
  MCP_TOOL_PREFIX,
  messageOf,
  ToolDefinition,
  type ModelPart,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import type { ResultSaver } from './full-result'
import {
  cappedOf,
  contentWithoutPictureData,
  fileTextOf,
  isOverLimit,
  previewOf,
  renderCall,
} from './render'
import {
  McpUnauthorizedError,
  McpUnavailableError,
  type McpCallResult,
  type McpToolInfo,
} from './types'

export const MCP_NAME_PREFIX = MCP_TOOL_PREFIX

export type McpTaskStarted = {
  serverTaskId: string
  pollIntervalMs: number | undefined
}

export type McpCallOutcome =
  | { kind: 'result'; result: McpCallResult }
  | { kind: 'task'; task: McpTaskStarted }

export type McpTaskRecord = (args: {
  threadId: string
  toolCallId: string
  tool: string
  serverTaskId: string
  pollIntervalMs: number | undefined
}) => Promise<{ ok: true } | { ok: false; reason: string }>

export type McpToolCaller = {
  name: string
  call(args: {
    tool: string
    input: unknown
    signal?: AbortSignal | undefined
  }): Promise<McpCallOutcome>
  recordTask?: McpTaskRecord | undefined
  save?: ResultSaver | undefined
}

const ACCEPTED_AS_TASK = (args: { server: string; tool: string; serverTaskId: string }): string =>
  `The '${args.server}' MCP server accepted this '${args.tool}' call as a task (task ${args.serverTaskId}). The result is not here yet: Atlas follows the task on its own and wakes this thread with the result when it ends. If the server needs the operator to open a page, such as an approval, Atlas shows the operator that page and learns the answer by itself: do not ask the operator to report back. Do not call the tool again to check, and do not wait on it. Continue with other work, or end the turn.`

const effectOf = (info: McpToolInfo): EToolEffect => {
  if (info.annotations?.readOnlyHint === true) return EToolEffect.Read
  if (info.annotations?.destructiveHint === true) return EToolEffect.Destructive
  return EToolEffect.Write
}

export const bridgeNameOf = (server: string, tool: string): string =>
  `${MCP_NAME_PREFIX}${server}__${tool}`

export class McpBridgeTool extends ToolDefinition {
  override readonly name: string
  override readonly description: string
  override readonly effect: EToolEffect
  override readonly inputSchema = z.record(z.string(), z.unknown())

  readonly server: string
  readonly tool: string
  readonly jsonSchema: unknown
  readonly deferred = true
  private readonly caller: () => McpToolCaller | undefined

  constructor(args: {
    server: string
    info: McpToolInfo
    caller: () => McpToolCaller | undefined
  }) {
    super()
    this.server = args.server
    this.tool = args.info.name
    this.name = bridgeNameOf(args.server, args.info.name)
    this.description = args.info.description ?? this.name
    this.effect = effectOf(args.info)
    this.jsonSchema = args.info.inputSchema
    this.caller = args.caller
    if (this.effect === EToolEffect.Read) this.isConcurrencySafe = () => true
  }

  override async invoke(args: ToolInvocation): Promise<ToolOutcome> {
    const caller = this.caller()
    if (caller === undefined)
      return { ok: false, reason: `the '${this.server}' MCP server is not connected` }

    let outcome: McpCallOutcome
    try {
      outcome = await caller.call({ tool: this.tool, input: args.input, signal: args.signal })
    } catch (error) {
      if (error instanceof McpUnauthorizedError)
        return {
          ok: false,
          reason: `the '${this.server}' MCP server needs a sign-in. Call operator_mcp_sign_in to start one`,
        }
      if (error instanceof McpUnavailableError) return { ok: false, reason: error.message }
      return {
        ok: false,
        reason: `the '${this.server}' MCP server rejected the call: ${messageOf(error)}`,
      }
    }

    if (outcome.kind === 'task') return await this.followedOf({ caller, args, task: outcome.task })

    const result = outcome.result

    const rendered = renderCall(result)
    if (result.isError === true) return { ok: false, reason: cappedOf(rendered.text) }

    const modelText = await this.modelTextOf({
      caller,
      result,
      text: rendered.text,
      name: `${this.server}-${this.tool}-${args.idempotencyKey}`,
      signal: args.signal,
    })
    const parts: readonly ModelPart[] = rendered.parts.map((part) =>
      part.type === 'text' ? { ...part, text: modelText } : part,
    )
    return {
      ok: true,
      output: {
        server: this.server,
        tool: this.tool,
        ...(result.structuredContent !== undefined
          ? { structuredContent: result.structuredContent }
          : { content: contentWithoutPictureData(result.content) }),
      },
      modelText,
      ...(parts.length > 0 ? { modelParts: parts } : {}),
    }
  }

  private async followedOf(args: {
    caller: McpToolCaller
    args: ToolInvocation
    task: McpTaskStarted
  }): Promise<ToolOutcome> {
    if (args.caller.recordTask === undefined)
      return {
        ok: false,
        reason: `the '${this.server}' MCP server started a task, but this session cannot follow it`,
      }
    const recorded = await args.caller.recordTask({
      threadId: args.args.threadId,
      toolCallId: args.args.callId ?? args.args.idempotencyKey,
      tool: this.tool,
      serverTaskId: args.task.serverTaskId,
      pollIntervalMs: args.task.pollIntervalMs,
    })
    if (!recorded.ok)
      return {
        ok: false,
        reason: `the '${this.server}' MCP server accepted this call as a task, but Atlas could not follow it (${recorded.reason}). The work may still run on the server; do not start it again.`,
      }
    return {
      ok: true,
      output: { server: this.server, tool: this.tool, taskId: args.task.serverTaskId },
      modelText: ACCEPTED_AS_TASK({
        server: this.server,
        tool: this.tool,
        serverTaskId: args.task.serverTaskId,
      }),
    }
  }

  private async modelTextOf(args: {
    caller: McpToolCaller
    result: McpCallResult
    text: string
    name: string
    signal: AbortSignal
  }): Promise<string> {
    if (!isOverLimit(args.text)) return args.text
    if (args.caller.save === undefined) return cappedOf(args.text)
    const saved = await args.caller.save({
      name: args.name,
      text: fileTextOf(args.result),
      signal: args.signal,
    })
    return previewOf({ text: args.text, saved })
  }
}
