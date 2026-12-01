type Listener = () => void

export type ShellTailsStore = {
  publish: (args: { sessionId: string; tails: Readonly<Record<string, string>> }) => void
  clear: (sessionId: string) => void
  tailOf: (args: { sessionId: string; shellId: string }) => string | undefined
  subscribe: (listener: Listener) => () => void
}

export const createShellTailsStore = (): ShellTailsStore => {
  const sessions = new Map<string, Readonly<Record<string, string>>>()
  const listeners = new Set<Listener>()
  const notify = () => {
    for (const listener of listeners) listener()
  }
  return {
    publish: ({ sessionId, tails }) => {
      if (sessions.get(sessionId) === tails) return
      sessions.set(sessionId, tails)
      notify()
    },
    clear: (sessionId) => {
      if (!sessions.delete(sessionId)) return
      notify()
    },
    tailOf: ({ sessionId, shellId }) => sessions.get(sessionId)?.[shellId],
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export const shellTailsStore = createShellTailsStore()
