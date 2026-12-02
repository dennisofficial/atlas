import { existsSync, writeFileSync } from 'node:fs'

import type { ModelPort } from '@dltech/atlas-core'
import type { SessionRuntimeFactory } from '@dltech/atlas-host'

export const OBSERVE_GATE_DEADLINE_MS = 15_000

const GATE_POLL_MS = 25

export type ObserveGate = {
  modelOf(inner: ModelPort): ModelPort
  runtimesOf(inner: SessionRuntimeFactory): SessionRuntimeFactory
}

const noGate: ObserveGate = {
  modelOf: (inner) => inner,
  runtimesOf: (inner) => inner,
}

const held = async (args: { path: string }): Promise<void> => {
  const deadline = Date.now() + OBSERVE_GATE_DEADLINE_MS
  while (!existsSync(args.path) && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, GATE_POLL_MS))
  }
}

export const observeGateOf = (args: { path: string | undefined }): ObserveGate => {
  const path = args.path
  if (path === undefined || path === '') return noGate
  const entered = `${path}.entered`
  let armed = false
  return {
    modelOf: (inner) => ({
      identity: inner.identity,
      traits: () => inner.traits?.() ?? {},
      step: (stepArgs) => {
        armed = true
        return inner.step(stepArgs)
      },
    }),
    runtimesOf: (inner) => async (claim) => {
      const runtime = await inner(claim)
      const watchedRepos = runtime.watchedRepos.bind(runtime)
      runtime.watchedRepos = async () => {
        if (!armed) return watchedRepos()
        if (!existsSync(entered)) writeFileSync(entered, '1')
        await held({ path })
        return watchedRepos()
      }
      return runtime
    },
  }
}
