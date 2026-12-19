import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent, sqliteRuntime } from '../index'
import type { AgentRuntime } from '../runtime'
import { driveAgentWorkflow } from '../workflow/drive'
import type {
  AgentTurnJob,
  AgentWorkflowPorts,
  AgentWorkflowResult,
  WorkflowInput,
  WorkflowTurn,
} from '../workflow/types'

export const database = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-workflow-'))
  return join(directory, 'thread.sqlite')
}

export const writeTool = (ran: () => void): ToolSet =>
  ({
    write: {
      ...tool({
        description: 'write a file',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => {
          ran()
          return `wrote ${path}`
        },
      }),
      needsApproval: true,
    },
  }) as unknown as ToolSet

export const agentOf = (args: {
  db: string
  script: readonly ScriptedModelStep[]
  ran?: () => void
  tools?: ToolSet
  runtime?: AgentRuntime
}) =>
  createAgent({
    model: new ScriptedModel(args.script),
    runtime: args.runtime ?? sqliteRuntime(args.db),
    analytics: false,
    ...(args.tools === undefined ? {} : { tools: args.tools }),
  })

export const askOnce: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
]

export const completed = (text: string): WorkflowTurn => ({ status: ETurnStatus.Completed, text })

export const paused = (callId: string): WorkflowTurn => ({
  status: ETurnStatus.Paused,
  callId,
  reason: 'ask',
})

export const portsOf = (args: {
  turns: readonly WorkflowTurn[]
  wakes?: number
  approvals?: readonly { approved: boolean }[]
}): AgentWorkflowPorts & {
  jobs: AgentTurnJob[]
  approvalTokens: string[]
  inputTokens: string[]
} => {
  const jobs: AgentTurnJob[] = []
  const approvalTokens: string[] = []
  const inputTokens: string[] = []
  const turns = [...args.turns]
  const wakes = Array.from({ length: args.wakes ?? 0 }, () => true)
  const approvals = [...(args.approvals ?? [])]
  return {
    jobs,
    approvalTokens,
    inputTokens,
    runTurn: async (job) => {
      jobs.push(job)
      const next = turns.shift()
      if (next === undefined) throw new Error('no scripted turn left')
      return next
    },
    waitForApproval: async ({ token }) => {
      approvalTokens.push(token)
      return approvals.shift() ?? { approved: false }
    },
    waitForInput: async ({ token }): Promise<WorkflowInput> => {
      inputTokens.push(token)
      if (wakes.pop() === undefined) throw new Error('no scripted input left')
      return { threadId: 'thread-1' }
    },
  }
}

export const drive = (args: {
  threadId?: string
  runId?: string
  waitForInput?: boolean
  maxTurns?: number
  turns: readonly WorkflowTurn[]
  wakes?: number
  approvals?: readonly { approved: boolean }[]
}): { result: Promise<AgentWorkflowResult>; ports: ReturnType<typeof portsOf> } => {
  const ports = portsOf(args)
  const result = driveAgentWorkflow({
    options: {
      threadId: args.threadId ?? 'thread-1',
      createAgent: () => {
        throw new Error('the ports do not build an agent')
      },
      ...(args.waitForInput === undefined ? {} : { waitForInput: args.waitForInput }),
      ...(args.maxTurns === undefined ? {} : { maxTurns: args.maxTurns }),
    },
    ports,
    runId: args.runId ?? 'run-1',
  })
  return { result, ports }
}
