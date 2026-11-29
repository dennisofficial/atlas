import { useLayoutEffect, useState } from 'react'
import { z } from 'zod'

export const REMEMBERED_KEYS_LIMIT = 200

const keysSchema = z.array(z.string())

export function recallKeys(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === null) return []
    const parsed = keysSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

function rememberKeys({ storageKey, keys }: { storageKey: string; keys: readonly string[] }) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(keys.slice(-REMEMBERED_KEYS_LIMIT)))
  } catch {}
}

export function useRememberedKeys(storageKey: string) {
  const [keys, setKeys] = useState<readonly string[]>([])
  useLayoutEffect(() => setKeys(recallKeys(storageKey)), [storageKey])

  const has = (key: string): boolean => keys.includes(key)

  const set = (args: { key: string; present: boolean }): void => {
    const others = keys.filter((existing) => existing !== args.key)
    const next = args.present ? [...others, args.key] : others
    setKeys(next)
    rememberKeys({ storageKey, keys: next })
  }

  return { has, set }
}
