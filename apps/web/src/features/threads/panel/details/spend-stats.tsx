'use client'

import type { TokenStats } from '@dltech/atlas-session-details'
import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export function Stat(props: { value: ReactNode; unit: string }) {
  return (
    <span className="flex h-4 items-center gap-1 whitespace-nowrap">
      <span className="text-foreground tabular-nums">{props.value}</span>
      <span>{props.unit}</span>
    </span>
  )
}

export function Tokens({ stats }: { stats: TokenStats }) {
  return (
    <span className="flex h-4 items-center gap-1.5 whitespace-nowrap tabular-nums">
      <span className="flex items-center gap-0.5">
        <ArrowUpIcon role="img" aria-label="Input tokens" className="size-3" />
        <span className="text-foreground">{stats.input}</span>
      </span>
      <span className="flex items-center gap-0.5">
        <ArrowDownIcon role="img" aria-label="Output tokens" className="size-3" />
        <span className="text-foreground">{stats.output}</span>
      </span>
    </span>
  )
}
