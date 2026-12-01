type Listener = () => void

export type SessionLiveStore<T> = {
  publish: (args: { sessionId: string; value: T }) => void
  clear: (sessionId: string) => void
  valueOf: (sessionId: string) => T | undefined
  subscribe: (listener: Listener) => () => void
}

export const createSessionLiveStore = <T>(): SessionLiveStore<T> => {
  const values = new Map<string, T>()
  const listeners = new Set<Listener>()
  const notify = () => {
    for (const listener of listeners) listener()
  }
  return {
    publish: ({ sessionId, value }) => {
      if (values.get(sessionId) === value) return
      values.set(sessionId, value)
      notify()
    },
    clear: (sessionId) => {
      if (!values.delete(sessionId)) return
      notify()
    },
    valueOf: (sessionId) => values.get(sessionId),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
