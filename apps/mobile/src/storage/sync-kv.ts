export type SyncKv = {
  get: (key: string) => string | null
  set: (args: { key: string; value: string }) => void
  clear: () => void
}

export const memoryBackedKv = (backing: SyncKv): SyncKv => {
  const latest = new Map<string, string | null>()
  return {
    get: (key) => {
      const held = latest.get(key)
      if (held !== undefined) return held
      const stored = backing.get(key)
      latest.set(key, stored)
      return stored
    },
    set: ({ key, value }) => {
      if (latest.get(key) === value) return
      latest.set(key, value)
      backing.set({ key, value })
    },
    clear: () => {
      latest.clear()
      backing.clear()
    },
  }
}

export const memorySyncKv = (): SyncKv => {
  const values = new Map<string, string>()
  return {
    get: (key) => values.get(key) ?? null,
    set: ({ key, value }) => {
      values.set(key, value)
    },
    clear: () => values.clear(),
  }
}
