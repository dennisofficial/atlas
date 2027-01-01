'use client'

import { CirclePause } from 'lucide-react'
import Link from 'next/link'

import { Button } from '@dltech/atlas-ui/components/button'

import { StatusCard } from '@/features/routines/parts/status-card'

export function FactoryOffStatus({ onTurnOn }: { onTurnOn: string }) {
  return (
    <StatusCard
      Icon={CirclePause}
      tone="text-foreground/70"
      title="Factory is off"
      description="Scheduled runs are stopped. The jobs, their backlogs and KPIs are kept."
    >
      <Button className="max-md:min-h-11" nativeButton={false} render={<Link href={onTurnOn} />}>
        Turn on
      </Button>
    </StatusCard>
  )
}
