import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ModelPort } from '@dltech/atlas-core'
import type { SessionRuntime, SessionRuntimeFactory } from '@dltech/atlas-host'
import { describe, expect, it } from 'bun:test'

import { observeGateOf } from '../observe-gate'

const modelOf = (): ModelPort =>
  ({
    identity: { ref: { providerId: 'rig', modelId: 'scripted' } },
    step: (async () => undefined) as unknown as ModelPort['step'],
  }) as unknown as ModelPort

const stepOnce = async (model: ModelPort): Promise<void> => {
  await model.step({} as Parameters<ModelPort['step']>[0])
}

const runtimeOf = (args: { watchedRepos?: () => Promise<readonly string[]> }): SessionRuntime => {
  let watched = 0
  return {
    get modelChoice() {
      watched += 1
      return { providerId: 'rig', modelId: 'scripted', watched }
    },
    watchedRepos: args.watchedRepos ?? (async () => []),
  } as unknown as SessionRuntime
}

const factoryOf =
  (runtime: SessionRuntime): SessionRuntimeFactory =>
  async () =>
    runtime

const claim = {
  sessionId: 'session-gate',
  podSessionId: 'pod-gate',
} as Parameters<SessionRuntimeFactory>[0]

const gatePath = (): string => join(mkdtempSync(join(tmpdir(), 'atlas-observe-gate-')), 'gate')

const until = async (check: () => boolean): Promise<void> => {
  for (let tick = 0; tick < 200 && !check(); tick += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 10))
  }
}

describe('the observation gate', () => {
  it('is the identity for both wrappers when no gate file is configured', () => {
    const gate = observeGateOf({ path: undefined })
    const model = modelOf()
    const factory = factoryOf(runtimeOf({}))

    expect(gate.modelOf(model)).toBe(model)
    expect(gate.runtimesOf(factory)).toBe(factory)
    expect(observeGateOf({ path: '' }).modelOf(model)).toBe(model)
  })

  it('gates the branch read only after the first model step', async () => {
    const path = gatePath()
    const gate = observeGateOf({ path })
    const runtime = await gate.runtimesOf(factoryOf(runtimeOf({})))(claim)

    expect(runtime.watchedRepos).toBeDefined()
    expect(await runtime.watchedRepos()).toEqual([])
    expect(existsSync(`${path}.entered`)).toBe(false)

    await stepOnce(gate.modelOf(modelOf()))

    let done = false
    const waiting = runtime.watchedRepos().then(() => {
      done = true
    })
    await until(() => existsSync(`${path}.entered`))
    expect(existsSync(`${path}.entered`)).toBe(true)
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
    expect(done).toBe(false)

    writeFileSync(path, '1')
    await waiting
    expect(done).toBe(true)
  })

  it('keeps the runtime it decorates, getters included', async () => {
    const gate = observeGateOf({ path: gatePath() })
    const runtime = runtimeOf({})
    const decorated = await gate.runtimesOf(factoryOf(runtime))(claim)

    expect(decorated).toBe(runtime)
    expect(decorated.modelChoice).toMatchObject({ providerId: 'rig' })
    await stepOnce(gate.modelOf(modelOf()))
  })
})
