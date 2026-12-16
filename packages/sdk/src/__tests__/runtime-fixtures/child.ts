import { appendFileSync, existsSync, readFileSync } from 'node:fs'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  toThreadId,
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

const optionalFlagOf = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

const callIdOf = (event: object): string | undefined =>
  'callId' in event && typeof event.callId === 'string' ? event.callId : undefined

const nameOf = (event: object): string | undefined =>
  'name' in event && typeof event.name === 'string' ? event.name : undefined

const holdUntilAborted = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) resolve()
    else signal.addEventListener('abort', () => resolve(), { once: true })
  })

type EffectToolOptions = {
  name: string
  effectsPath: string
  block: boolean
  ready: () => void
}

class EffectTool extends SchemaTool<typeof emptySchema> {
  readonly name: string
  readonly description = 'records one durable effect before it returns'
  readonly effect = EToolEffect.Write
  readonly inputSchema = emptySchema
  override readonly pathFields = TAKES_NO_PATHS
  private readonly options: EffectToolOptions

  constructor(options: EffectToolOptions) {
    super()
    this.name = options.name
    this.options = options
  }

  protected override async run(args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    appendFileSync(this.options.effectsPath, `${this.name} ${args.idempotencyKey}\n`)
    if (this.options.block) {
      this.options.ready()
      await holdUntilAborted(args.signal)
    }
    return { ok: true, output: 'effected', modelText: 'effected' }
  }
}

const SCRIPTS: Readonly<Record<string, (gate: string) => readonly ScriptedModelStep[]>> = {
  'crash-in-tool': () => [{ calls: [{ callId: 'c1', name: 'effect_write', input: {} }] }],
  'crash-at-next-step': (gate) => [
    { calls: [{ callId: 'c1', name: 'effect_incr', input: {} }] },
    { text: 'after tool', gateFile: gate },
  ],
  complete: () => [{ text: 'done' }],
  resume: () => [{ text: 'recovered' }, { text: 'after resume' }],
}

const textOfSaid = (event: object): string => {
  if (!('parts' in event) || !Array.isArray(event.parts)) return ''
  return event.parts
    .map((part: { type: string; text?: string }) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('')
}

const summaryOf = (args: {
  scenario: string
  statuses: readonly string[]
  texts: readonly (string | undefined)[]
  requests: readonly unknown[]
  requestTexts: readonly string[]
  events: readonly object[]
  effects: string
}): string =>
  JSON.stringify({
    scenario: args.scenario,
    statuses: args.statuses,
    texts: args.texts,
    requests: args.requests.length,
    requestTexts: args.requestTexts,
    events: args.events.map((event) => ({
      type: (event as { type: string }).type,
      callId: callIdOf(event),
      name: nameOf(event),
      interrupted: 'interrupted' in event ? event.interrupted : undefined,
      text:
        (event as { type: string }).type === 'user-said'
          ? (event as { text?: string }).text
          : textOfSaid(event),
      inboxId: 'inboxId' in event ? event.inboxId : undefined,
    })),
    effectLines: (existsSync(args.effects) ? readFileSync(args.effects, 'utf8') : '')
      .split('\n')
      .filter((line) => line !== ''),
  })

const main = async (): Promise<void> => {
  const scenario = flagOf('scenario')
  const mode = flagOf('mode')
  const dir = flagOf('dir')
  const threadId = toThreadId(flagOf('thread'))
  const leaseMs = Number(flagOf('leaseMs'))
  const toolName = optionalFlagOf('tool')
  const effectsPath = `${dir}/effects`
  const runtime = sqliteRuntime({ path: flagOf('db'), leaseMs })
  const scriptOf = SCRIPTS[scenario]
  if (scriptOf === undefined) throw new Error(`unknown scenario ${scenario}`)
  const gate = `${dir}/never-${mode}`

  let ready = false
  const readyOnce = (): void => {
    if (ready) return
    ready = true
    process.stdout.write('READY\n')
  }

  const model = new ScriptedModel(scriptOf(gate), undefined, (path) => existsSync(path))
  const readyAtRequest = scenario === 'crash-at-next-step' && mode === 'drive' ? 2 : undefined
  if (readyAtRequest !== undefined) {
    const step = model.step.bind(model)
    let requests = 0
    model.step = async (args) => {
      requests += 1
      if (requests === readyAtRequest) readyOnce()
      return step(args)
    }
  }

  const tools =
    toolName === undefined
      ? []
      : [
          new EffectTool({
            name: toolName,
            effectsPath,
            block: scenario === 'crash-in-tool' && mode === 'drive',
            ready: readyOnce,
          }),
        ]
  const agent = createAgent({ runtime, threadId, model, tools, analytics: false })
  try {
    if (mode === 'drive') await agent.enqueue('go')
    const result: TurnResult = await agent.resume()
    const events = await agent.history()
    process.stdout.write(
      `RESULT ${summaryOf({
        scenario,
        statuses: [result.status],
        texts: [result.text],
        requests: model.requests,
        requestTexts: model.requests.map((request) => JSON.stringify(request.assembled.messages)),
        events,
        effects: effectsPath,
      })}\n`,
    )
  } catch (error) {
    process.stdout.write(
      `ERROR ${JSON.stringify({
        scenario,
        mode,
        message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        requests: model.requests.length,
        effects: existsSync(effectsPath) ? readFileSync(effectsPath, 'utf8') : '',
      })}\n`,
    )
    process.exitCode = 1
  } finally {
    await runtime.close()
  }
}

await main()
