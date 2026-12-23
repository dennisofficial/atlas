type Listener = (report: unknown) => unknown

// Electron's contextBridge hands the preload a new proxy for a function on every call, so an off
// call never matches the listener an earlier on call added.
export function isolatedBridge(names: readonly string[]) {
  const held = new Map<string, Set<Listener>>()
  const bridge: Record<string, unknown> = {}
  const listenersOf = (name: string): Set<Listener> => {
    const known = held.get(name) ?? new Set<Listener>()
    held.set(name, known)
    return known
  }
  const proxied =
    (listener: Listener): Listener =>
    (report) =>
      listener(report)

  for (const name of names) {
    bridge[`on${name}`] = (listener: Listener) => void listenersOf(name).add(proxied(listener))
    bridge[`off${name}`] = (listener: Listener) => void listenersOf(name).delete(proxied(listener))
  }

  return {
    bridge,
    registered: (name: string): number => listenersOf(name).size,
    emit: (name: string, report: unknown): unknown[] =>
      [...listenersOf(name)].map((listener) => listener(report)),
  }
}
