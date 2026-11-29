'use client'

import Link from 'next/link'
import { CheckIcon, LayersIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@dltech/atlas-ui/components/popover'
import { cn } from '@dltech/atlas-ui/lib/utils'

import {
  EValueSourceState,
  type IValueSource,
  type IValueSourceRow,
} from '@dltech/atlas-client/settings'

const ROW_CLASS = 'flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm'

function ChainRowBody({ row }: { row: IValueSourceRow }) {
  return (
    <>
      <span className={cn('flex min-w-0 items-center gap-1.5', row.isWinner && 'font-medium')}>
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          {row.isWinner ? <CheckIcon className="size-3.5" /> : null}
        </span>
        <span className="truncate">{row.name}</span>
      </span>
      <span className="shrink-0 font-mono text-xs text-muted-foreground">{row.valueLabel}</span>
    </>
  )
}

function ChainRow({ row }: { row: IValueSourceRow }): ReactNode {
  if (row.href === null) {
    return (
      <li>
        <div className={ROW_CLASS}>
          <ChainRowBody row={row} />
        </div>
      </li>
    )
  }
  return (
    <li>
      <Link href={row.href} className={cn(ROW_CLASS, 'hover:bg-muted')}>
        <ChainRowBody row={row} />
      </Link>
    </li>
  )
}

export function SourceChain({ chain }: { chain: readonly IValueSourceRow[] }) {
  return (
    <ul aria-label="Where this value comes from" className="flex flex-col">
      {chain.map((row) => (
        <ChainRow key={row.layer} row={row} />
      ))}
    </ul>
  )
}

export function SourceLabel({ source }: { source: IValueSource }) {
  const inherited = source.state === EValueSourceState.Inherited
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="row" className={inherited ? 'text-link' : undefined} />
        }
      >
        <LayersIcon data-icon="inline-start" />
        {source.label}
      </PopoverTrigger>
      <PopoverContent align="start" size="sm">
        <div className="px-2 pt-1">
          <PopoverHeader>
            <PopoverTitle>Where this value comes from</PopoverTitle>
            <PopoverDescription>The highest layer that sets a value wins.</PopoverDescription>
          </PopoverHeader>
        </div>
        <SourceChain chain={source.chain} />
      </PopoverContent>
    </Popover>
  )
}
