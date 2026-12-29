'use client'

import { useState, type ReactNode } from 'react'
import {
  ChevronRightIcon,
  CircleCheckIcon,
  CircleStopIcon,
  CircleXIcon,
  LoaderCircleIcon,
  TerminalIcon,
} from 'lucide-react'
import { cn } from 'cn'

import { BrandMark, type EBrand } from '#components/brand-mark'

export const SUBAGENT_TILE_CAP = 5

export interface SubagentGroupMark {
  key: string
  brand?: EBrand
  monogram: string
  running: boolean
  terminal?: boolean
}

export interface SubagentGroupProps {
  title: string
  counts: string
  span: string
  running: boolean
  failed?: boolean
  stopped?: boolean
  marks: SubagentGroupMark[]
  tileCap?: number
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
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
      {mark.terminal === true ? (
        <TerminalIcon
          aria-hidden
          className="size-3.5 text-muted-foreground motion-reduce:animate-none"
        />
      ) : mark.brand === undefined ? (
        <span className="text-[0.65rem] font-semibold uppercase text-muted-foreground">
          {mark.monogram}
        </span>
      ) : (
        <BrandMark brand={mark.brand} size="sm" />
      )}
    </span>
  )
}

function StateMark({
  running,
  failed,
  stopped,
}: {
  running: boolean
  failed: boolean
  stopped: boolean
}) {
  if (running) {
    return (
      <span role="img" aria-label="running" className="flex shrink-0 items-center">
        <LoaderCircleIcon
          aria-hidden
          className="size-3.5 animate-spin text-muted-foreground motion-reduce:animate-none"
        />
      </span>
    )
  }
  if (failed) {
    return (
      <span role="img" aria-label="failed" className="flex shrink-0 items-center">
        <CircleXIcon aria-hidden className="size-3.5 text-destructive" />
      </span>
    )
  }
  if (stopped) {
    return (
      <span role="img" aria-label="stopped" className="flex shrink-0 items-center">
        <CircleStopIcon aria-hidden className="size-3.5 text-muted-foreground" />
      </span>
    )
  }
  return (
    <span role="img" aria-label="done" className="flex shrink-0 items-center">
      <CircleCheckIcon aria-hidden className="size-3.5 text-success" />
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
  failed = false,
  stopped = false,
  marks,
  tileCap = SUBAGENT_TILE_CAP,
  open: heldOpen,
  defaultOpen = true,
  onOpenChange,
  children,
}: SubagentGroupProps) {
  const [ownOpen, setOwnOpen] = useState(defaultOpen)
  const open = heldOpen ?? ownOpen
  const handleToggle = () => {
    setOwnOpen(!open)
    onOpenChange?.(!open)
  }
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
        <span className="hidden shrink-0 -space-x-1 @md:flex">
          {shown.map((mark) => (
            <MarkTile key={mark.key} mark={mark} />
          ))}
          {hidden > 0 ? <OverflowTile count={hidden} /> : null}
        </span>
        <span className="min-w-0 truncate whitespace-nowrap text-sm text-foreground">{title}</span>
        <StateMark running={running} failed={failed} stopped={stopped} />
        <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">{counts}</span>
        <span className="ml-auto shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground @max-sm:sr-only">
          {span}
        </span>
        <ChevronRightIcon
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground/50 transition-transform @max-sm:ml-auto',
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
