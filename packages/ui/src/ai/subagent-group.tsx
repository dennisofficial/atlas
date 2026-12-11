'use client'

import { useState, type ReactNode } from 'react'
import { ChevronRightIcon } from 'lucide-react'
import { cn } from 'cn'

import { BrandMark, type EBrand } from '#components/brand-mark'

export const SUBAGENT_TILE_CAP = 5

export interface SubagentGroupMark {
  key: string
  brand?: EBrand
  monogram: string
  running: boolean
}

export interface SubagentGroupProps {
  title: string
  counts: string
  span: string
  running: boolean
  marks: SubagentGroupMark[]
  tileCap?: number
  defaultOpen?: boolean
  children: ReactNode
}

function MarkTile({ mark }: { mark: SubagentGroupMark }) {
  return (
    <span
      className={cn(
        'flex size-6 items-center justify-center rounded-md bg-muted ring-2 ring-background',
        mark.running && 'animate-pulse',
      )}
    >
      {mark.brand === undefined ? (
        <span className="text-[0.65rem] font-semibold uppercase text-muted-foreground">
          {mark.monogram}
        </span>
      ) : (
        <BrandMark brand={mark.brand} size="sm" />
      )}
    </span>
  )
}

function OverflowTile({ count }: { count: number }) {
  return <MarkTile mark={{ key: 'overflow', monogram: `+${count}`, running: false }} />
}

export function SubagentGroup({
  title,
  counts,
  span,
  running,
  marks,
  tileCap = SUBAGENT_TILE_CAP,
  defaultOpen,
  children,
}: SubagentGroupProps) {
  const [userOpen, setUserOpen] = useState<boolean>()
  const open = userOpen ?? defaultOpen ?? running
  const handleToggle = () => setUserOpen(!open)
  const shown = marks.length > tileCap ? marks.slice(0, tileCap) : marks
  const hidden = marks.length - shown.length

  return (
    <div className="@container rounded-xl bg-foreground/[0.03] p-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={handleToggle}
        className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-foreground/[0.04] focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex shrink-0 -space-x-1">
          {shown.map((mark) => (
            <MarkTile key={mark.key} mark={mark} />
          ))}
          {hidden > 0 ? <OverflowTile count={hidden} /> : null}
        </span>
        <span className="min-w-0 truncate whitespace-nowrap text-sm text-foreground">{title}</span>
        <span className="hidden shrink-0 whitespace-nowrap text-xs text-muted-foreground @min-[24rem]:inline">
          {counts}
        </span>
        <span className="ml-auto shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {span}
        </span>
        <ChevronRightIcon
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground/50 transition-transform',
            open && 'rotate-90',
          )}
        />
      </button>
      <div
        data-slot="subagent-group-rows"
        className="mt-1 flex flex-col gap-0.5 px-0.5"
        hidden={!open}
      >
        {children}
      </div>
    </div>
  )
}
