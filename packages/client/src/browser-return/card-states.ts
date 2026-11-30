export type CardStates = {
  stateOf: (key: string) => string | undefined
  remember: (args: { key: string; state: string }) => void
  subscribe: (listener: () => void) => () => void
}

export const createCardStates = (): CardStates => {
  const states = new Map<string, string>()
  const listeners = new Set<() => void>()

  return {
    stateOf: (key) => states.get(key),
    remember: ({ key, state }) => {
      states.set(key, state)
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export const cardStates = createCardStates()
