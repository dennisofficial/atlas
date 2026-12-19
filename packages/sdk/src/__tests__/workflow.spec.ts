import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent, sqliteRuntime } from '../index'
import { driveAgentWorkflow } from '../workflow/drive'
import { runAgentTurnStep } from '../workflow/step'
import { agentApprovalToken, agentInputToken } from '../workflow/tokens'
import type {
  AgentTurnJob,
  AgentWorkflowPorts,
  AgentWorkflowResult,
  WorkflowTurn,
} from '../workflow/types'
import { approvalOf } from '../workflow/workflow'

const database = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-workflow-'))
  return join(directory, 'thread.sqlite')
}

const writeTool = (ran: () => void): ToolSet =>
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

const agentOf = (args: {
  db: string
  script: readonly ScriptedModelStep[]
  ran?: () => void
  tools?: ToolSet
}) =>
  createAgent({
    model: new ScriptedModel(args.script),
    runtime: sqliteRuntime(args.db),
    analytics: false,
    ...(args.tools === undefined ? {} : { tools: args.tools }),
  })

const askOnce: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
]

const completed = (text: string): WorkflowTurn => ({ status: ETurnStatus.Completed, text })

const paused = (callId: string): WorkflowTurn => ({
  status: ETurnStatus.Paused,
  callId,
  reason: 'ask',
})

const portsOf = (args: {
  turns: readonly WorkflowTurn[]
  inputs?: readonly { input: string; idempotencyKey?: string }[]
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
  const inputs = [...(args.inputs ?? [])]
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
    waitForInput: async ({ token }) => {
      inputTokens.push(token)
      const next = inputs.shift()
      if (next === undefined) throw new Error('no scripted input left')
      return next
    },
  }
}

const drive = (args: {
  threadId?: string
  waitForInput?: boolean
  maxTurns?: number
  turns: readonly WorkflowTurn[]
  inputs?: readonly { input: string; idempotencyKey?: string }[]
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
  })
  return { result, ports }
}

describe('runAgentTurnStep', () => {
  test('answers a first turn and returns a value the workflow can persist', async () => {
    const db = await database()
    const turn = await runAgentTurnStep({
      createAgent: () => agentOf({ db, script: [{ text: 'answered' }] }),
      threadId: 'wf-turn',
      input: 'hello',
    })

    expect(turn.status).toBe(ETurnStatus.Completed)
    expect(turn.text).toBe('answered')
    expect(JSON.parse(JSON.stringify(turn))).toEqual(turn)
  })

  test('a second step resumes the same thread, then reports idle', async () => {
    const db = await database()
    const build = (script: readonly ScriptedModelStep[]) => () => agentOf({ db, script })

    const first = await runAgentTurnStep({
      createAgent: build([{ text: 'one' }]),
      threadId: 'wf-second',
      input: 'first',
    })
    expect(first.text).toBe('one')

    const second = await runAgentTurnStep({
      createAgent: build([{ text: 'two' }]),
      threadId: 'wf-second',
      input: 'second',
    })
    expect(second.text).toBe('two')

    const idle = await runAgentTurnStep({
      createAgent: build([]),
      threadId: 'wf-second',
    })
    expect(idle.status).toBe(ETurnStatus.Idle)
  })

  test('asks for approval, then runs the call once when the answer arrives', async () => {
    const db = await database()
    const ran: string[] = []
    const build = (script: readonly ScriptedModelStep[]) => () =>
      agentOf({ db, script, tools: writeTool(() => ran.push('write')) })

    const asked = await runAgentTurnStep({
      createAgent: build(askOnce),
      threadId: 'wf-approval',
      input: 'write it',
    })
    expect(asked.status).toBe(ETurnStatus.Paused)
    expect(asked.callId).toBe('c1')
    expect(typeof asked.reason).toBe('string')
    expect(ran).toEqual([])

    const answered = await runAgentTurnStep({
      createAgent: build([{ text: 'done' }]),
      threadId: 'wf-approval',
      answer: { callId: 'c1', approved: true },
    })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(answered.text).toBe('done')
    expect(ran).toEqual(['write'])
  })
})

describe('driveAgentWorkflow', () => {
  test('parks on the approval hook and runs the answered turn', async () => {
    const { result, ports } = drive({
      turns: [paused('c1'), completed('done')],
      approvals: [{ approved: true }],
    })

    expect(await result).toEqual({
      status: ETurnStatus.Completed,
      text: 'done',
      turns: [paused('c1'), completed('done')],
    })
    expect(ports.approvalTokens).toEqual([
      agentApprovalToken({ threadId: 'thread-1', callId: 'c1' }),
    ])
    expect(ports.jobs).toHaveLength(2)
    expect(ports.jobs[0]?.answer).toBeUndefined()
    expect(ports.jobs[1]?.answer).toEqual({ callId: 'c1', approved: true })
  })

  test('a denial still resumes the turn with the answer', async () => {
    const { result, ports } = drive({
      turns: [paused('c2'), completed('stopped')],
      approvals: [{ approved: false }],
    })

    await result
    expect(ports.jobs[1]?.answer).toEqual({ callId: 'c2', approved: false })
  })

  test('waits on the input hook when waitForInput is on', async () => {
    const { result, ports } = drive({
      waitForInput: true,
      turns: [completed('first'), { status: ETurnStatus.Idle }],
      inputs: [{ input: 'more', idempotencyKey: 'k1' }],
    })

    const driven = await result
    expect(driven.status).toBe(ETurnStatus.Idle)
    expect(driven.turns).toHaveLength(2)
    expect(ports.inputTokens).toEqual([agentInputToken('thread-1')])
    expect(ports.jobs[1]?.input).toBe('more')
    expect(ports.jobs[1]?.idempotencyKey).toBe('k1')
  })

  test('returns a failed turn without waiting for a hook', async () => {
    const failed: WorkflowTurn = { status: ETurnStatus.Failed, message: 'provider down' }
    const { result, ports } = drive({ turns: [failed] })

    expect(await result).toEqual({ status: ETurnStatus.Failed, turns: [failed] })
    expect(ports.approvalTokens).toEqual([])
  })

  test('stops with the turn count it was given', async () => {
    const { result } = drive({
      maxTurns: 1,
      turns: [paused('c1'), completed('never')],
      approvals: [{ approved: true }],
    })

    await expect(result).rejects.toThrow('reached maxTurns (1)')
  })
})

describe('workflow tokens', () => {
  test('name the thread and the call so a route handler can rebuild them', () => {
    expect(agentApprovalToken({ threadId: 'pr-1', callId: 'c1' })).toBe('atlas-approval:pr-1:c1')
    expect(agentInputToken('pr-1')).toBe('atlas-input:pr-1')
    expect(agentApprovalToken({ threadId: 'pr-1', callId: 'c1' })).not.toBe(agentInputToken('pr-1'))
  })
})

describe('approvalOf', () => {
  test('keeps the answer and rejects a payload for another call', () => {
    expect(approvalOf({ payload: { approved: true }, callId: 'c1' })).toEqual({ approved: true })
    expect(approvalOf({ payload: { approved: true, callId: 'c1' }, callId: 'c1' })).toEqual({
      approved: true,
    })
    expect(() => approvalOf({ payload: { approved: true, callId: 'c2' }, callId: 'c1' })).toThrow(
      'names call c2',
    )
  })
})
