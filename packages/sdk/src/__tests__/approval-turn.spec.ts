import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { EToolApproval, type ToolApproval } from '../approvals'
import {
  createAgent,
  EToolEffect,
  SchemaTool,
  sqliteRuntime,
  TAKES_NO_PATHS,
  type Agent,
  type ToolOutcome,
  type ToolRun,
  type TurnResult,
} from '../index'

const database = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-approval-turn-'))
  return join(directory, 'thread.sqlite')
}

const writeTool = (ran: () => void, needsApproval: boolean): ToolSet =>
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
      needsApproval,
    },
  }) as unknown as ToolSet

const agentOver = (args: {
  db: string
  script: readonly ScriptedModelStep[]
  ran: () => void
  needsApproval?: boolean
  toolApproval?: ToolApproval
}): Agent =>
  createAgent({
    model: new ScriptedModel(args.script),
    runtime: sqliteRuntime(args.db),
    tools: writeTool(args.ran, args.needsApproval ?? true),
    analytics: false,
    ...(args.toolApproval === undefined ? {} : { toolApproval: args.toolApproval }),
  })

const askOnce = (callId: string): readonly ScriptedModelStep[] => [
  { calls: [{ callId, name: 'write', input: { path: 'a.txt' } }] },
]

const typesOf = async (agent: Agent): Promise<readonly string[]> =>
  (await agent.history()).map((event) => event.type)

const pausedCallIdOf = (result: TurnResult): string => {
  if (result.status !== ETurnStatus.Paused) throw new Error(`expected paused, got ${result.status}`)
  return result.callId
}

const readSchema = z.object({ path: z.string() })

class ReadTool extends SchemaTool<typeof readSchema> {
  readonly name = 'read'
  readonly description = 'read a file'
  readonly effect = EToolEffect.Read
  readonly inputSchema = readSchema
  override readonly pathFields = TAKES_NO_PATHS
  override isConcurrencySafe = (): boolean => true

  constructor(private readonly ran: () => void) {
    super()
  }

  protected override async run(args: ToolRun<typeof readSchema>): Promise<ToolOutcome> {
    this.ran()
    return { ok: true, output: args.input.path, modelText: args.input.path }
  }
}

describe('approval round trips through the agent', () => {
  test('a paused call is still paused on a second resume and runs once when allowed', async () => {
    const db = await database()
    const ran: string[] = []

    const first = agentOver({ db, script: askOnce('c1'), ran: () => ran.push('c1') })
    const asked = await first.send('write it')
    expect(asked.status).toBe(ETurnStatus.Paused)
    expect(pausedCallIdOf(asked)).toBe('c1')
    expect(ran).toEqual([])

    const second = agentOver({ db, script: [{ text: 'done' }], ran: () => ran.push('c1') })
    const again = await second.resume()
    expect(again.status).toBe(ETurnStatus.Paused)
    expect(pausedCallIdOf(again)).toBe('c1')
    expect(ran).toEqual([])

    const answered = await second.respondToApproval({ callId: 'c1', approved: true })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(answered.text).toBe('done')
    expect(ran).toEqual(['c1'])

    const reopened = agentOver({ db, script: [{ text: 'done' }], ran: () => ran.push('c1') })
    expect((await reopened.resume()).status).toBe(ETurnStatus.Idle)
    expect(ran).toEqual(['c1'])
  })

  test('a rejected call never runs and the turn finishes once', async () => {
    const db = await database()
    const ran: string[] = []

    const first = agentOver({ db, script: askOnce('c1'), ran: () => ran.push('c1') })
    expect((await first.send('write it')).status).toBe(ETurnStatus.Paused)

    const second = agentOver({ db, script: [{ text: 'done' }], ran: () => ran.push('c1') })
    const answered = await second.respondToApproval({ callId: 'c1', approved: false })

    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(answered.text).toBe('done')
    expect(ran).toEqual([])
    const types = await typesOf(second)
    expect(types).toContain('tool-denied')
    expect(types).not.toContain('tool-result')
  })

  test('a stored denial is honored after restart even when the new configuration approves', async () => {
    const db = await database()
    const ran: string[] = []

    const first = agentOver({ db, script: askOnce('c1'), ran: () => ran.push('c1') })
    expect((await first.send('write it')).status).toBe(ETurnStatus.Paused)

    const approving = agentOver({
      db,
      script: [{ text: 'done' }],
      ran: () => ran.push('c1'),
      toolApproval: { write: EToolApproval.Approved },
    })
    const waiting = await approving.resume()
    expect(waiting.status).toBe(ETurnStatus.Paused)
    expect(ran).toEqual([])

    const answered = await approving.respondToApproval({ callId: 'c1', approved: false })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(ran).toEqual([])
    expect(await typesOf(approving)).toContain('tool-denied')
  })

  test('the policy is consulted once for a call that is already awaiting an answer', async () => {
    const db = await database()
    let evaluated = 0
    const ran: string[] = []
    const policy = async (): Promise<EToolApproval> => {
      evaluated += 1
      return EToolApproval.UserApproval
    }

    const first = agentOver({
      db,
      script: askOnce('c1'),
      ran: () => ran.push('c1'),
      needsApproval: false,
      toolApproval: policy,
    })
    expect((await first.send('write it')).status).toBe(ETurnStatus.Paused)
    expect(evaluated).toBe(1)

    const second = agentOver({
      db,
      script: [{ text: 'done' }],
      ran: () => ran.push('c1'),
      needsApproval: false,
      toolApproval: policy,
    })
    expect((await second.resume()).status).toBe(ETurnStatus.Paused)
    expect(evaluated).toBe(1)
    expect(ran).toEqual([])
  })

  test('two calls awaiting approval are answered separately and each runs once', async () => {
    const db = await database()
    const ran: string[] = []
    const script: readonly ScriptedModelStep[] = [
      {
        calls: [
          { callId: 'c1', name: 'read', input: { path: 'a.txt' } },
          { callId: 'c2', name: 'read', input: { path: 'b.txt' } },
        ],
      },
    ]
    const agentFor = (steps: readonly ScriptedModelStep[]): Agent =>
      createAgent({
        model: new ScriptedModel(steps),
        runtime: sqliteRuntime(db),
        tools: [new ReadTool(() => ran.push('read'))],
        toolApproval: { read: EToolApproval.UserApproval },
        analytics: false,
      })

    const first = agentFor(script)
    const asked = await first.send('read both')
    expect(asked.status).toBe(ETurnStatus.Paused)

    const second = agentFor([{ text: 'done' }])
    const stillWaiting = await second.respondToApproval({ callId: 'c2', approved: true })
    expect(stillWaiting.status).toBe(ETurnStatus.Paused)
    expect(ran).toEqual([])

    const answered = await second.respondToApproval({ callId: 'c1', approved: true })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(ran).toEqual(['read', 'read'])
  })

  test('a non-boolean answer is refused and the call stays paused', async () => {
    const db = await database()
    const ran: string[] = []

    const first = agentOver({ db, script: askOnce('c1'), ran: () => ran.push('c1') })
    expect((await first.send('write it')).status).toBe(ETurnStatus.Paused)

    const second = agentOver({ db, script: [{ text: 'done' }], ran: () => ran.push('c1') })
    await expect(
      second.respondToApproval({ callId: 'c1', approved: 'yes' as unknown as boolean }),
    ).rejects.toThrow('must be a boolean')
    expect(ran).toEqual([])
    expect((await second.resume()).status).toBe(ETurnStatus.Paused)
  })
})
