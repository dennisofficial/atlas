import type { PrStateWire } from '@dltech/atlas-wire/web'

export type PrStatesConsumer = { onStates: (states: readonly PrStateWire[]) => void }

export type PrStatesSourceHandle = { add: (consumer: PrStatesConsumer) => () => void }

export type UnprovenEnding = { failures: number; at: number }

export type TeardownCap = { windowStartedAt: number; sentInWindow: number; suppressed: number }

export type PrStatesRegistry = {
  sources: WeakMap<object, PrStatesSourceHandle>
  unprovenEndings: WeakMap<object, UnprovenEnding>
  cap: TeardownCap
  moduleCopies: number
}

const REGISTRY_SLOT = Symbol.for('atlas.web.prStatesRegistry')

const freshCap = (): TeardownCap => ({
  windowStartedAt: Number.NEGATIVE_INFINITY,
  sentInWindow: 0,
  suppressed: 0,
})

const isRegistry = (value: unknown): value is PrStatesRegistry =>
  typeof value === 'object' && value !== null && 'sources' in value && 'cap' in value

export const prStatesRegistry = (): PrStatesRegistry => {
  const held: unknown = Reflect.get(globalThis, REGISTRY_SLOT)
  if (isRegistry(held)) return held
  const created: PrStatesRegistry = {
    sources: new WeakMap(),
    unprovenEndings: new WeakMap(),
    cap: freshCap(),
    moduleCopies: 0,
  }
  Reflect.set(globalThis, REGISTRY_SLOT, created)
  return created
}

export const countPrStatesModuleCopy = (): void => {
  prStatesRegistry().moduleCopies += 1
}

export const resetPrStatesRegistryForTests = (): void => {
  const registry = prStatesRegistry()
  registry.sources = new WeakMap()
  registry.unprovenEndings = new WeakMap()
  registry.cap = freshCap()
}
