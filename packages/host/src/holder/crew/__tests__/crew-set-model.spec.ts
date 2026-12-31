import { describe, expect, it } from 'bun:test'

import {
  agentModelOf,
  EEffort,
  EFinishReason,
  ModelPort,
  refKey,
  type ModelChoice,
  type ModelStepResult,
  type ProviderIdentity,
} from '@dltech/atlas-core'
import type { ThreadId } from '@dltech/atlas-core'

import { liveChildModelOf } from '../live-child-model'
import { AT, BRIEF, flush, ofType, rigOf, roomOf, runtimeOf, spawnInStep } from './spawn-step-rig'

const PICKED: ModelChoice = {
  ref: { providerId: 'openai', modelId: 'gpt-picked' },
  effort: EEffort.Low,
  fast: false,
}

class NamedModel extends ModelPort {
  constructor(
    private readonly choice: ModelChoice,
    private readonly ran: string[],
  ) {
    super()
  }

  get identity(): ProviderIdentity {
    return { id: this.choice.ref.providerId, modelId: this.choice.ref.modelId }
  }

  async step(): Promise<ModelStepResult> {
    this.ran.push(refKey(this.choice.ref))
    return {
      parts: [{ type: 'text', text: 'done' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
    }
  }
}

const trackedRuntime = (ran: string[]) => {
  const base = runtimeOf(new NamedModel(PICKED, []))
  return { ...base, modelOf: (choice: ModelChoice) => new NamedModel(choice, ran) }
}

const spawned = async () => {
  const rig = await rigOf()
  const ran: string[] = []
  const room = roomOf({ ...rig, runtime: trackedRuntime(ran) })
  const child = await spawnInStep(() =>
    room.spawn({ agentType: 'general-purpose', intent: 'probe', prompt: BRIEF }),
  )
  await flush()
  return { ...rig, room, ran, agentId: child.agentId as ThreadId }
}

describe('setting the model of a sub-agent', () => {
  it('records the whole choice at spawn, with its effort and fast mode', async () => {
    const { parent } = await spawned()
    expect(ofType(parent.events, 'agent-spawned')[0]?.model).toMatchObject({
      effort: expect.any(String),
      fast: expect.any(Boolean),
    })
  })

  it('runs the next turn on the picked model and records the pick once', async () => {
    const { room, parent, ran, agentId } = await spawned()
    const before = ran.length

    expect(await room.setModel({ agentId, choice: PICKED })).toBe(true)
    expect(await room.setModel({ agentId, choice: { ...PICKED } })).toBe(true)
    await room.say({ agentId, text: 'one more thing' })
    await flush()

    expect(ofType(parent.events, 'agent-model-set')).toMatchObject([
      { agentId, model: agentModelOf({ choice: PICKED, label: refKey(PICKED.ref) }) },
    ])
    expect(ran.slice(before)).toEqual([refKey(PICKED.ref)])
  })

  it('keeps the pick after another host adopts the sub-agent', async () => {
    const { plane, parent, epoch, agentId } = await spawned()
    const ran: string[] = []
    const takeover = roomOf({ plane, parent, epoch, runtime: trackedRuntime(ran) })
    await takeover.adoptAll([
      {
        agentId,
        agentType: 'general-purpose',
        intent: 'probe',
        group: undefined,
        spawnedAt: AT,
        worktree: undefined,
        model: agentModelOf({ choice: PICKED, label: 'Picked' }),
      },
    ])
    await takeover.say({ agentId, text: 'one more thing' })
    await flush()
    expect(ran).toEqual([refKey(PICKED.ref)])
  })

  it('answers false for an agent this session never spawned', async () => {
    const { room } = await spawned()
    expect(await room.setModel({ agentId: 'ghost', choice: PICKED })).toBe(false)
  })
})

describe('the live model of a running sub-agent', () => {
  it('switches at the next step and keeps one port for an unchanged choice', async () => {
    const ran: string[] = []
    const built: string[] = []
    const base = trackedRuntime(ran)
    let choice = base.modelChoice
    const model = liveChildModelOf({
      runtime: {
        ...base,
        modelOf: (next) => {
          built.push(refKey(next.ref))
          return base.modelOf(next)
        },
      },
      choice: () => choice,
    })
    const step = { assembled: {} as never, tools: [], signal: new AbortController().signal }
    await model.step(step)
    await model.step(step)
    choice = PICKED
    await model.step(step)

    const first = refKey(base.modelChoice.ref)
    expect(ran).toEqual([first, first, refKey(PICKED.ref)])
    expect(built).toEqual([first, refKey(PICKED.ref)])
    expect(model.identity.modelId).toBe('gpt-picked')
  })
})
