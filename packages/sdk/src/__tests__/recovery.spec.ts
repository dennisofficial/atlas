import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  createEventBodySchema,
  defaultPipeline,
  EMPTY_PROMPT,
  EToolEffect,
  toRunId,
  toThreadId,
} from '@dltech/atlas-core'
import {
  ETurnStatus,
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import { FakeTool, ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { normalizeProviderFailure } from '@dltech/atlas-model-runtime/failure'

import { RandomIds } from '../ids'
import { driveThread, recoverThread } from '../recovery'
import { fileStore, type EventStore } from '../store'
import { SdkRecord } from '../store-record'
import { buildTooling, type Tooling } from '../tools'

const THREAD = toThreadId('main')
const CRASH = new Error('the process died after the dispatch was persisted')

const directoryOf = (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-sdk-recovery-'))

const crashingStore = (inner: EventStore): EventStore => {
  let crashed = false
  return {
    kind: inner.kind,
    load: (threadId) => inner.load(threadId),
    append: async (args) => {
      if (!crashed && args.events.some((event) => event.type === 'tool-result')) {
        crashed = true
        throw CRASH
      }
      await inner.append(args)
    },
  }
}

const countedTool = (args: { name: string; effect: EToolEffect; count: () => void }): FakeTool =>
  new FakeTool(args.name, 'ok', args.count, args.effect)

const toolingOf = (tool: FakeTool): Tooling =>
  buildTooling({ definitions: [tool], selected: () => [] })

const recordOver = (store: EventStore): SdkRecord =>
  new SdkRecord({
    ids: new RandomIds(),
    store,
    bodySchema: createEventBodySchema({}),
  })

const runnerOver = (args: {
  record: SdkRecord
  tooling: Tooling
  directory: string
  script: readonly ScriptedModelStep[]
}): LoopTurnRunner =>
  new LoopTurnRunner({
    record: args.record,
    modelContext: args.record,
    model: new ScriptedModel(args.script),
    ids: new RandomIds(),
    assembly: defaultPipeline({
      prompt: () => EMPTY_PROMPT,
      launchDirectory: args.directory,
    }),
    tools: () => args.tooling.declarations(),
    dispatch: new HookedToolDispatcher({
      registry: args.tooling.registry,
      hooks: new HookChain({}),
    }),
    launchDirectory: args.directory,
    normalizeFailure: normalizeProviderFailure,
  })

const sendOnce = (args: { runner: LoopTurnRunner }): Promise<TurnOutcome> =>
  driveThread({
    runner: args.runner,
    threadId: THREAD,
    signal: new AbortController().signal,
    resume: false,
  })

const crashOn = async (args: { directory: string; tool: FakeTool }): Promise<void> => {
  const store = crashingStore(fileStore(args.directory))
  const tooling = toolingOf(args.tool)
  const runner = runnerOver({
    record: recordOver(store),
    tooling,
    directory: args.directory,
    script: [{ calls: [{ callId: 'call-1', name: args.tool.name, input: {} }] }],
  })

  await expect(runner.say({ threadId: THREAD, text: 'write the note' })).rejects.toThrow(
    CRASH.message,
  )
}

const kindsOf = (rows: readonly unknown[]): string[] =>
  rows.map((row) => (row as { type: string }).type)

const settleOver = async (args: { directory: string; tool: FakeTool }): Promise<void> => {
  const tooling = toolingOf(args.tool)
  await recoverThread({
    record: recordOver(fileStore(args.directory)),
    ids: new RandomIds(),
    threadId: THREAD,
    tooling,
  })
}

const anewTurn = async (args: { directory: string; tool: FakeTool }): Promise<TurnOutcome> => {
  const tooling = toolingOf(args.tool)
  return sendOnce({
    runner: runnerOver({
      record: recordOver(fileStore(args.directory)),
      tooling,
      directory: args.directory,
      script: [{ text: 'all done' }],
    }),
  })
}

describe('a thread that crashed between a dispatch and its result', () => {
  test('replays the write when nothing settles the interrupted call', async () => {
    const directory = await directoryOf()
    let writes = 0
    const count = (): void => {
      writes += 1
    }
    await crashOn({
      directory,
      tool: countedTool({ name: 'write_note', effect: EToolEffect.Write, count }),
    })

    const prefix = await fileStore(directory).load(THREAD)

    expect(kindsOf(prefix)).toContain('tool-dispatched')
    expect(kindsOf(prefix)).not.toContain('tool-result')
    expect(writes).toBe(1)

    await anewTurn({
      directory,
      tool: countedTool({ name: 'write_note', effect: EToolEffect.Write, count }),
    })

    expect(writes).toBe(2)
  })

  test('a write is settled interrupted and never runs again', async () => {
    const directory = await directoryOf()
    let writes = 0
    const count = (): void => {
      writes += 1
    }
    const tool = countedTool({ name: 'write_note', effect: EToolEffect.Write, count })
    await crashOn({ directory, tool })
    await settleOver({ directory, tool })

    const outcome = await anewTurn({ directory, tool })
    const results = (await recordOver(fileStore(directory)).rows(THREAD)).filter(
      (row) => (row as { type: string }).type === 'tool-result',
    )

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(writes).toBe(1)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ name: 'write_note', interrupted: true })
  })

  test('a read is held and runs again on the next turn', async () => {
    const directory = await directoryOf()
    let reads = 0
    const count = (): void => {
      reads += 1
    }
    const tool = countedTool({ name: 'read_note', effect: EToolEffect.Read, count })
    await crashOn({ directory, tool })
    await settleOver({ directory, tool })

    const outcome = await anewTurn({ directory, tool })
    const results = (await recordOver(fileStore(directory)).rows(THREAD)).filter(
      (row) => (row as { type: string }).type === 'tool-result',
    )

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(reads).toBe(2)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ name: 'read_note' })
    expect(results[0]).not.toMatchObject({ interrupted: true })
  })

  test('a second recovery records nothing more for the same claim', async () => {
    const directory = await directoryOf()
    const tool = countedTool({
      name: 'write_note',
      effect: EToolEffect.Write,
      count: () => undefined,
    })
    await crashOn({ directory, tool })

    await settleOver({ directory, tool })
    await settleOver({ directory, tool })

    const rows = await fileStore(directory).load(THREAD)

    expect(kindsOf(rows).filter((kind) => kind === 'tool-result')).toHaveLength(1)
  })
})

describe('driveThread', () => {
  test('resumes the runner when the log owes a continuation', async () => {
    const seen: string[] = []
    const runner = {
      runTurn: async (): Promise<TurnOutcome> => {
        seen.push('run')
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      },
      resume: async (): Promise<TurnOutcome> => {
        seen.push('resume')
        return { status: ETurnStatus.Completed, runId: toRunId('run-1') }
      },
    }

    await driveThread({
      runner: runner as unknown as LoopTurnRunner,
      threadId: THREAD,
      signal: new AbortController().signal,
      resume: true,
    })

    expect(seen).toEqual(['resume'])
  })
})
