'use client'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#components/select'

import { PodOptionReason } from './pod-option-reason'
import { InlineSpinner } from './status-dot'

export const POD_DISK_GROW_SIZES: readonly number[] = [30, 40, 60, 80, 100]

export function podDiskGrowOptionsOf(args: { limitGb: number }): number[] {
  const currentGb = Math.round(args.limitGb)
  return POD_DISK_GROW_SIZES.filter((size) => size > currentGb)
}

export function podDiskGrowingGbOf(args: {
  limitGb: number | undefined
  pendingGb: number | undefined
}): number | undefined {
  if (args.limitGb === undefined || args.pendingGb === undefined) return undefined
  return Math.round(args.pendingGb) > Math.round(args.limitGb) ? args.pendingGb : undefined
}

export interface PodDiskControlProps {
  limitGb: number | undefined
  growingGb?: number | undefined
  disabled?: boolean | undefined
  unavailableReasonOf?: ((diskGb: number) => string | undefined) | undefined
  onGrow?: ((diskGb: number) => void) | undefined
}

export function PodDiskSelect(props: PodDiskControlProps) {
  const limitGb = props.limitGb
  const known = limitGb !== undefined
  const options = limitGb === undefined ? [] : podDiskGrowOptionsOf({ limitGb })
  const growingGb = props.growingGb === undefined ? undefined : Math.round(props.growingGb)
  if (known && options.length === 0 && growingGb === undefined) return null

  const reasonOf = (size: number) => props.unavailableReasonOf?.(size)

  const handleValueChange = (next: unknown) => {
    const picked = options.find((size) => size === next)
    if (picked === undefined || reasonOf(picked) !== undefined) return
    props.onGrow?.(picked)
  }

  const currentGb = limitGb === undefined ? undefined : Math.round(limitGb)
  const offered = currentGb === undefined ? [] : [currentGb, ...options]
  const sizes =
    growingGb === undefined || offered.includes(growingGb) ? offered : [...offered, growingGb]

  return (
    <Select
      items={sizes.map((size) => ({ value: size, label: `${size} GB` }))}
      value={growingGb ?? currentGb ?? null}
      onValueChange={handleValueChange}
      disabled={props.disabled === true || !known || growingGb !== undefined}
    >
      <SelectTrigger size="sm" aria-label="Disk size" className="shrink-0 text-xs">
        {growingGb === undefined ? null : <InlineSpinner />}
        <SelectValue placeholder="Disk" />
      </SelectTrigger>
      <SelectContent align="end" className="w-auto min-w-(--anchor-width)">
        {sizes.map((size) => {
          const reason = size === currentGb ? undefined : reasonOf(size)
          return (
            <PodOptionReason key={size} reason={reason}>
              <SelectItem value={size} disabled={size === currentGb || reason !== undefined}>
                {size} GB
              </SelectItem>
            </PodOptionReason>
          )
        })}
      </SelectContent>
    </Select>
  )
}
