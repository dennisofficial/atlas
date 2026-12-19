import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent, sqliteRuntime } from '../index'
import type { AgentRuntime } from '../runtime'
import { driveAgentWorkflow } from '../workflow/drive'
import { runAgentTurnStep } from '../workflow/step'
import { agentApprovalToken, agentInputToken } from '../workflow/tokens'
import type {
  AgentTurnJob,
  AgentWorkflowPorts,
  AgentWorkflowResult,
  WorkflowInput,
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
  runtime?: AgentRuntime
}) =>
  createAgent({
    model: new ScriptedModel(args.script),
    runtime: args.runtime ?? sqliteRuntime(args.db),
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

const drive = (args: {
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

describe('runAgentTurnStep job identity', () => {
  test('a retried step returns the recorded result without running the turn again', async () => {
    const db = await database()
    const runtime = sqliteRuntime(db)
    const job: AgentTurnJob = {
      createAgent: () => agentOf({ db, runtime, script: [{ text: 'answered' }] }),
      threadId: 'wf-retry',
      jobId: 'run-1:0',
      input: 'hello',
    }

    const first = await runAgentTurnStep(job)
    expect(first.status).toBe(ETurnStatus.Completed)
    expect(first.text).toBe('answered')
    const record = await runtime.jobs?.read('run-1:0')
    expect(record?.result).toEqual(first)

    const committed = await runtime.load('main')
    const again = await runAgentTurnStep({
      ...job,
      createAgent: () => agentOf({ db, runtime, script: [] }),
    })
    expect(again).toEqual(first)
    expect(await runtime.load('main')).toHaveLength(committed.length)
  })

  test('a retry after the commit lost its result rebuilds the turn from the thread', async () => {
    const db = await database()
    const runtime = sqliteRuntime(db)
    const dying = {
      ...runtime,
      jobs: {
        begin: (args: Parameters<NonNullable<AgentRuntime['jobs']>['begin']>[0]) =>
          runtime.jobs!.begin(args),
        read: (jobId: string) => runtime.jobs!.read(jobId),
        settle: async () => {
          throw new Error('the process died before it recorded the result')
        },
      },
    }

    await expect(
      runAgentTurnStep({
        createAgent: () => agentOf({ db, runtime: dying, script: [{ text: 'answered' }] }),
        threadId: 'wf-commit',
        jobId: 'run-2:0',
        input: 'hello',
      }),
    ).rejects.toThrow('the process died')

    const retried = await runAgentTurnStep({
      createAgent: () => agentOf({ db, runtime, script: [] }),
      threadId: 'wf-commit',
      jobId: 'run-2:0',
      input: 'hello',
    })
    expect(retried.status).toBe(ETurnStatus.Completed)
    expect(retried.text).toBe('answered')
    expect((await runtime.jobs?.read('run-2:0'))?.result).toEqual(retried)
  })

  test('a retry after a newer turn returns the older turn the job ran', async () => {
    const db = await database()
    const runtime = sqliteRuntime(db)
    const dying = {
      ...runtime,
      jobs: {
        begin: (args: Parameters<NonNullable<AgentRuntime['jobs']>['begin']>[0]) =>
          runtime.jobs!.begin(args),
        read: (jobId: string) => runtime.jobs!.read(jobId),
        settle: async () => {
          throw new Error('the process died before it recorded the result')
        },
      },
    }

    await expect(
      runAgentTurnStep({
        createAgent: () => agentOf({ db, runtime: dying, script: [{ text: 'first answer' }] }),
        threadId: 'wf-interleave',
        jobId: 'run-4:0',
        input: 'one',
      }),
    ).rejects.toThrow('the process died')

    const second = await runAgentTurnStep({
      createAgent: () => agentOf({ db, script: [{ text: 'second answer' }] }),
      threadId: 'wf-interleave',
      jobId: 'run-4:1',
      input: 'two',
    })
    expect(second.text).toBe('second answer')

    const retried = await runAgentTurnStep({
      createAgent: () => agentOf({ db, runtime, script: [] }),
      threadId: 'wf-interleave',
      jobId: 'run-4:0',
      input: 'one',
    })

    expect(retried).toEqual(completed('first answer'))
    const reader = await agentOf({ db, runtime, script: [] })
    const inputs = (await reader.history()).filter((row) => row.type === 'user-said')
    expect(inputs).toHaveLength(2)
  })

  test('rejects a job id that is reused for different work', async () => {
    const db = await database()
    const job: AgentTurnJob = {
      createAgent: () => agentOf({ db, script: [{ text: 'one' }] }),
      threadId: 'wf-conflict',
      jobId: 'run-3:0',
      input: 'one',
    }

    await runAgentTurnStep(job)
    await expect(
      runAgentTurnStep({ ...job, createAgent: () => agentOf({ db, script: [] }), input: 'two' }),
    ).rejects.toThrow('already recorded with different work')
  })

  test('a step without a job id runs the turn as before', async () => {
    const db = await database()
    const turn = await runAgentTurnStep({
      createAgent: () => agentOf({ db, script: [{ text: 'plain' }] }),
      threadId: 'wf-plain',
      input: 'hello',
    })

    expect(turn.text).toBe('plain')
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
      wakes: 1,
    })

    const driven = await result
    expect(driven.status).toBe(ETurnStatus.Idle)
    expect(driven.turns).toHaveLength(2)
    expect(ports.inputTokens).toEqual([agentInputToken('thread-1')])
    expect(ports.jobs[1]?.input).toBeUndefined()
  })

  test('names every turn step from the run id and its index', async () => {
    const { result, ports } = drive({
      runId: 'run-9',
      turns: [paused('c1'), completed('done')],
      approvals: [{ approved: true }],
    })

    await result
    expect(ports.jobs.map((job) => job.jobId)).toEqual(['run-9:0', 'run-9:1'])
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
