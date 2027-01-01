import { createContext, type ReactNode, useContext } from 'react'

import { KpiCard, KpiCardPlaceholder } from '../kpi-card'
import { kpiReadingOf, type ReadKpiFence } from './kpi-reading'
import type { MdBlock, EMdBlock } from './md-block'

const KpiFenceContext = createContext<ReadKpiFence | undefined>(undefined)

export const KpiFenceProvider = KpiFenceContext.Provider

export const KpiStreamingContext = createContext(false)

export const KpiFenceOr = ({
  block,
  children,
}: {
  block: Extract<MdBlock, { type: EMdBlock.Code }>
  children: ReactNode
}) => {
  const read = useContext(KpiFenceContext)
  const streaming = useContext(KpiStreamingContext)
  const reading = kpiReadingOf({ block, read, streaming })
  if (reading === null) return <>{children}</>
  if ('pending' in reading) return <KpiCardPlaceholder count={reading.pending} />
  return <KpiCard kpis={reading.kpis} />
}
