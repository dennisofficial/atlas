'use client'

import { useState } from 'react'

import { Slider } from '@dltech/atlas-ui/components/slider'

import type { SettingField } from '../data/personal/setting-fields'
import { ESettingFieldKind } from '../data/personal/setting-fields'

type RangeField = Extract<SettingField, { kind: ESettingFieldKind.Range }>

const numberOf = (next: number | readonly number[], fallback: number): number =>
  typeof next === 'number' ? next : (next[0] ?? fallback)

export function SettingRangeControl({
  field,
  value,
  onCommit,
}: {
  field: RangeField
  value: number
  onCommit: (next: number) => void
}) {
  const [dragged, setDragged] = useState<number | null>(null)
  const shown = dragged ?? value

  const handleValueChange = (next: number | readonly number[]) =>
    setDragged(numberOf(next, field.min))

  const handleValueCommitted = (next: number | readonly number[]) => {
    setDragged(null)
    const committed = numberOf(next, field.min)
    if (committed !== value) onCommit(committed)
  }

  return (
    <div className="flex w-56 items-center gap-3">
      <Slider
        aria-label={field.title}
        min={field.min}
        max={field.max}
        step={field.step}
        value={shown}
        onValueChange={handleValueChange}
        onValueCommitted={handleValueCommitted}
      />
      <span className="w-16 shrink-0 text-right font-mono text-xs text-muted-foreground">
        {shown}
        {field.unit}
      </span>
    </div>
  )
}
