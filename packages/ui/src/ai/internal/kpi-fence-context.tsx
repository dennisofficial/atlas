'use client'

import { createContext, useContext, type ReactNode } from 'react'

export type KpiCardItem = {
  label: string
  value: string
  suffix: string
  change: string
  delta?: string
  isGood: boolean | null
  target: string | null
  trend: readonly number[]
  summary: string
}

export type KpiFenceReading = { kpis: readonly KpiCardItem[] } | { pending: number }

export type ReadKpiFence = (args: { source: string; closed: boolean }) => KpiFenceReading | null

const KpiFenceContext = createContext<ReadKpiFence | undefined>(undefined)

export function KpiFenceProvider({ read, children }: { read: ReadKpiFence; children: ReactNode }) {
  return <KpiFenceContext.Provider value={read}>{children}</KpiFenceContext.Provider>
}

export function useKpiFenceReader(): ReadKpiFence | undefined {
  return useContext(KpiFenceContext)
}
