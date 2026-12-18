'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export interface SpawnGroupDisclosure {
  isOpen: (key: string) => boolean
  setOpen: (args: { key: string; open: boolean }) => void
}

const SpawnGroupDisclosureContext = createContext<SpawnGroupDisclosure | null>(null)

export const collapsedGroupsAfter = ({
  collapsed,
  key,
  open,
}: {
  collapsed: ReadonlySet<string>
  key: string
  open: boolean
}): ReadonlySet<string> => {
  if (open !== collapsed.has(key)) return collapsed
  const next = new Set(collapsed)
  if (open) next.delete(key)
  else next.add(key)
  return next
}

export function SpawnGroupDisclosureProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const setOpen = useCallback((args: { key: string; open: boolean }) => {
    setCollapsed((current) => collapsedGroupsAfter({ collapsed: current, ...args }))
  }, [])
  const value = useMemo(
    () => ({ isOpen: (key: string) => !collapsed.has(key), setOpen }),
    [collapsed, setOpen],
  )
  return (
    <SpawnGroupDisclosureContext.Provider value={value}>
      {children}
    </SpawnGroupDisclosureContext.Provider>
  )
}

export const useSpawnGroupDisclosure = (): SpawnGroupDisclosure | null =>
  useContext(SpawnGroupDisclosureContext)
