'use client'

import { Ellipsis } from 'lucide-react'
import { useState } from 'react'

import { routineKpiViewOf } from '@dltech/atlas-core'
import type { RoutineKpi } from '@dltech/atlas-protocol'
import { KpiCard } from '@dltech/atlas-ui/ai/kpi-card'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@dltech/atlas-ui/components/dropdown-menu'

import { LibraryConfirmDialog } from '@/features/settings/parts/library-confirm-dialog'

function RoutineKpiMenu({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Actions for ${label}`}
            className="text-muted-foreground"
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
  )
}

export function RoutineKpiSection({
  kpis,
  onRemove,
}: {
  kpis: readonly RoutineKpi[] | undefined
  onRemove: (key: string) => void
}) {
  const [removing, setRemoving] = useState<RoutineKpi | null>(null)
  if (kpis === undefined || kpis.length === 0) return null

  const handleAction = (index: number) => {
    const kpi = kpis[index]
    if (kpi === undefined) return null
    return <RoutineKpiMenu label={kpi.label} onRemove={() => setRemoving(kpi)} />
  }
  const handleDialogOpenChange = (open: boolean) => {
    if (!open) setRemoving(null)
  }
  const handleConfirm = () => {
    if (removing === null) return
    onRemove(removing.key)
    setRemoving(null)
  }

  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xs text-muted-foreground">KPIs</h2>
        <span className="text-xs text-muted-foreground">Change from previous reading</span>
      </div>
      <KpiCard variant="rows" kpis={kpis.map(routineKpiViewOf)} actionOf={handleAction} />
      <LibraryConfirmDialog
        open={removing !== null}
        onOpenChange={handleDialogOpenChange}
        title={`Remove ${removing?.label ?? 'this KPI'}?`}
        description="This deletes the KPI and all of its readings. Runs stop recording it."
        confirmLabel="Remove"
        onConfirm={handleConfirm}
      />
    </section>
  )
}
