'use client'

import { useState, type ReactNode } from 'react'
import { ChevronRightIcon } from 'lucide-react'
import { cn } from 'cn'

import { BrandMark, type EBrand } from '#components/brand-mark'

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
  defaultOpen?: boolean
  children: ReactNode
}

export function SubagentGroup({
  title,
  counts,
  span,
  running,
  marks,
  defaultOpen,
  children,
}: SubagentGroupProps) {
  const [userOpen, setUserOpen] = useState<boolean>()
  const open = userOpen ?? defaultOpen ?? running
  const handleToggle = () => setUserOpen(!open)

  return (
    <div className="rounded-xl bg-foreground/[0.03] p-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={handleToggle}
        className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-foreground/[0.04] focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex shrink-0 -space-x-1">
          {marks.map((mark) => (
            <span
              key={mark.key}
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
          ))}
        </span>
        <span className="text-sm text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{counts}</span>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">{span}</span>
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
