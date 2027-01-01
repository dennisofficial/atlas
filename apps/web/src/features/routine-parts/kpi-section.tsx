'use client'

import { Ellipsis } from 'lucide-react'
import { useState } from 'react'

import { routineKpiViewOf } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@dltech/atlas-ui/components/dropdown-menu'

import { LibraryConfirmDialog } from '@/features/settings/parts/library-confirm-dialog'

import { KpiReading } from './kpi-reading'

const MENU_SLOT =
  'shrink-0 md:pointer-fine:absolute md:pointer-fine:-right-6 md:pointer-fine:opacity-0 md:pointer-fine:group-hover:opacity-100 md:pointer-fine:group-focus-within:opacity-100 md:pointer-fine:has-data-popup-open:opacity-100'

function KpiMenu({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <div className={MENU_SLOT}>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={`Actions for ${label}`}
              className="relative text-muted-foreground max-md:after:absolute max-md:after:-inset-2.5 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
            />
          }
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onClick={onRemove}>
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function KpiSection({
  kpis,
  emptyWords,
  showTargets = false,
  onRemove,
}: {
  kpis: readonly RoutineKpi[] | undefined
  emptyWords: string
  showTargets?: boolean
  onRemove?: ((key: string) => void) | undefined
}) {
  const [removing, setRemoving] = useState<RoutineKpi | null>(null)
  if (kpis === undefined) return null
  const measured = kpis.some((kpi) => kpi.points.length > 1)

  const handleDialogOpenChange = (open: boolean) => {
    if (!open) setRemoving(null)
  }
  const handleConfirm = () => {
    if (removing === null) return
    onRemove?.(removing.key)
    setRemoving(null)
  }

  return (
    <section aria-label="KPIs" className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">KPIs</h2>
        {measured ? (
          <span className="text-xs text-foreground/70">Change from previous reading</span>
        ) : null}
      </div>
      {kpis.length === 0 ? (
        <p className="text-foreground/70">{emptyWords}</p>
      ) : (
        <ul className="divide-y divide-border/80">
          {kpis.map((kpi) => {
            const target = showTargets ? routineKpiViewOf(kpi).target : null
            return (
              <li
                key={kpi.key}
                className="group relative flex min-h-11 items-center justify-between gap-3"
              >
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {kpi.label}
                  {target === null ? null : (
                    <span className="ms-1.5 text-xs whitespace-nowrap text-foreground/70">
                      {target}
                    </span>
                  )}
                </span>
                <KpiReading kpi={kpi} />
                {onRemove === undefined ? null : (
                  <KpiMenu label={kpi.label} onRemove={() => setRemoving(kpi)} />
                )}
              </li>
            )
          })}
        </ul>
      )}
      {onRemove === undefined ? null : (
        <LibraryConfirmDialog
          open={removing !== null}
          onOpenChange={handleDialogOpenChange}
          title={`Remove ${removing?.label ?? 'this KPI'}?`}
          description="This deletes the KPI and all of its readings. Runs stop recording it."
          confirmLabel="Remove"
          onConfirm={handleConfirm}
        />
      )}
    </section>
  )
}
