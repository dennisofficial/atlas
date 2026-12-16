import { appendFileSync } from 'node:fs'

import {
  EToolEffect,
  ModelPort,
  SchemaTool,
  TAKES_NO_PATHS,
  toThreadId,
  type ModelStepResult,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent } from '../../index'
import { sqliteRuntime } from '../../runtime/backends'
import type { TurnResult } from '../../types'

const emptySchema = z.object({}).strict()

const flagOf = (name: string): string => {
  const index = process.argv.indexOf(`--${name}`)
  const value = index === -1 ? undefined : process.argv[index + 1]
  if (value === undefined) throw new Error(`missing --${name}`)
  return value
}

const say = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

type Hold = {
  settled: Promise<void>
  release: () => void
  wait: (signal: AbortSignal) => Promise<void>
}

const holdOf = (): Hold => {
  let release: () => void = () => {}
  const settled = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    settled,
    release,
    wait: (signal) =>
      new Promise<void>((resolve) => {
        if (signal.aborted) {
          resolve()
          return
        }
        const onAbort = (): void => resolve()
        signal.addEventListener('abort', onAbort, { once: true })
        void settled.then(() => {
          signal.removeEventListener('abort', onAbort)
          resolve()
        })
      }),
  }
}

type TrialModelOptions = { effectsPath: string; hold: Hold | undefined }

class TrialModel extends ModelPort {
  readonly identity = { id: 'trial-scripted', modelId: 'trial-1' }
  requests = 0
  private readonly inner: ScriptedModel
  private readonly options: TrialModelOptions

  constructor(steps: readonly ScriptedModelStep[], options: TrialModelOptions) {
    super()
    this.inner = new ScriptedModel(steps, this.identity)
    this.options = options
  }

  override traits(): ReturnType<ScriptedModel['traits']> {
    return this.inner.traits()
  }

  step = async (args: Parameters<ModelPort['step']>[0]): Promise<ModelStepResult> => {
    this.requests += 1
    appendFileSync(this.options.effectsPath, `model ${this.requests}\n`)
    say(`REQUEST ${this.requests}`)
    const hold = this.options.hold
    if (hold !== undefined) {
      if (!args.signal.aborted) say('HOLDING')
      await hold.wait(args.signal)
      if (args.signal.aborted) {
        say('ABORTING')
        await hold.settled
      }
    }
    return await this.inner.step(args)
  }
}

type HoldToolOptions = { effectsPath: string; hold: Hold }

class HoldTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'hold_tool'
  readonly description = 'records one durable effect and holds until the parent releases it'
  readonly effect = EToolEffect.Write
  readonly inputSchema = emptySchema
  override readonly pathFields = TAKES_NO_PATHS
  private readonly options: HoldToolOptions

  constructor(options: HoldToolOptions) {
    super()
    this.options = options
  }

  protected override async run(args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    appendFileSync(this.options.effectsPath, 'tool\n')
    say('TOOL-HOLDING')
    await this.options.hold.wait(args.signal)
    return { ok: true, output: 'held', modelText: 'held' }
  }
}

const summaryOf = (args: { command: string; result: TurnResult; requests: number }): string =>
  JSON.stringify({
    command: args.command,
    status: args.result.status,
    stopReason: args.result.stopReason ?? null,
    text: args.result.text ?? null,
    requests: args.requests,
  })

const main = async (): Promise<void> => {
  const mode = flagOf('mode')
  const dir = flagOf('dir')
  const threadId = toThreadId(flagOf('thread'))
  const script = flagOf('script')
  const leaseMs = Number(flagOf('leaseMs'))
  const effectsPath = `${dir}/effects`
  const runtime = sqliteRuntime({ path: flagOf('db'), leaseMs })

  const SCRIPTS: Readonly<Record<string, readonly ScriptedModelStep[]>> = {
    gate: [{ text: 'gated' }],
    'tool-then-text': [
      { calls: [{ callId: 'c1', name: 'hold_tool', input: {} }] },
      { text: 'recovered' },
    ],
    text: [{ text: 'recovered' }],
  }
  const steps = SCRIPTS[script]
  if (steps === undefined) throw new Error(`unknown script ${script}`)

  const modelHold = script === 'gate' ? holdOf() : undefined
  const toolHold = script === 'tool-then-text' ? holdOf() : undefined
  const holds = [modelHold, toolHold].filter((hold): hold is Hold => hold !== undefined)
  const model = new TrialModel(steps, { effectsPath, hold: modelHold })
  const tools = toolHold === undefined ? [] : [new HoldTool({ effectsPath, hold: toolHold })]
  const agent = createAgent({ runtime, threadId, model, tools, analytics: false })

  if (mode === 'status') {
    try {
      say(`STATUS ${JSON.stringify(await agent.status())}`)
      say(`REQUESTS ${model.requests}`)
    } finally {
      await runtime.close()
    }
    return
  }

  const dispatch = async (command: string): Promise<void> => {
    try {
      if (command === 'run' || command === 'resume') {
        const result = command === 'run' ? await agent.send('go') : await agent.resume()
        say(`RESULT ${summaryOf({ command, result, requests: model.requests })}`)
        return
      }
      if (command === 'pause') {
        say(`PAUSED ${JSON.stringify(await agent.pause())}`)
        return
      }
      if (command === 'stop') {
        say(`STOPPED ${JSON.stringify(await agent.stop())}`)
        return
      }
      if (command === 'status') {
        say(`STATUS ${JSON.stringify(await agent.status())}`)
        return
      }
      if (command === 'release') {
        for (const hold of holds) hold.release()
        say('RELEASED')
        return
      }
      say(`ERROR ${JSON.stringify({ command, message: 'unknown command' })}`)
    } catch (error) {
      say(`ERROR ${JSON.stringify({ command, message: messageOf(error) })}`)
    }
  }

  say('READY')
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of Bun.stdin.stream()) {
    buffer += decoder.decode(chunk, { stream: true })
    let newline = buffer.indexOf('\n')
    while (newline !== -1) {
      const command = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (command === 'exit') {
        await runtime.close()
        return
      }
      if (command !== '') void dispatch(command)
      newline = buffer.indexOf('\n')
    }
  }
  await runtime.close()
}

await main()
