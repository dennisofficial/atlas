import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'

import { sqliteRuntime } from '../index'
import type { AgentRuntime } from '../runtime'
import { runAgentTurnStep } from '../workflow/step'
import type { AgentTurnJob } from '../workflow/types'

import { agentOf, completed, database } from './workflow-fixture'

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

  test('a retry of a job with no input returns the turn it ran, not a newer one', async () => {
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
    const opener = await agentOf({ db, script: [] })
    await opener.enqueue('one')

    await expect(
      runAgentTurnStep({
        createAgent: () => agentOf({ db, runtime: dying, script: [{ text: 'first answer' }] }),
        threadId: 'wf-no-input',
        jobId: 'run-5:0',
      }),
    ).rejects.toThrow('the process died')

    const secondOpener = await agentOf({ db, script: [] })
    await secondOpener.enqueue('two')
    const second = await runAgentTurnStep({
      createAgent: () => agentOf({ db, script: [{ text: 'second answer' }] }),
      threadId: 'wf-no-input',
      jobId: 'run-5:1',
    })
    expect(second.text).toBe('second answer')

    const retried = await runAgentTurnStep({
      createAgent: () => agentOf({ db, runtime, script: [] }),
      threadId: 'wf-no-input',
      jobId: 'run-5:0',
    })

    expect(retried).toEqual(completed('first answer'))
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
