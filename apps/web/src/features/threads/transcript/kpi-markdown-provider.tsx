'use client'

import type { ReactNode } from 'react'

import { kpiFenceOf } from '@dltech/atlas-core'
import { KpiFenceProvider } from '@dltech/atlas-ui/ai/kpi-card'

export function KpiMarkdownProvider({ children }: { children: ReactNode }) {
  return <KpiFenceProvider read={kpiFenceOf}>{children}</KpiFenceProvider>
}
