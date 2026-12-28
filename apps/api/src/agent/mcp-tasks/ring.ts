type Listener = () => void

const listeners = new Set<Listener>()

export const mcpTaskRing = {
  ring: (): void => {
    for (const listener of [...listeners]) listener()
  },
  on: (listener: Listener): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}

export const ringMcpTasks = (): void => {
  mcpTaskRing.ring()
}
