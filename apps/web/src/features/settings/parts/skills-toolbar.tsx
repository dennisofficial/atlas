'use client'

import { SearchIcon } from 'lucide-react'
import type { ESkillUsagePeriod } from '@dltech/atlas-wire/web'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { ToggleGroup, ToggleGroupItem } from '@dltech/atlas-ui/components/toggle-group'

import { SKILL_USAGE_PERIOD_OPTIONS, skillUsagePeriodOf } from '@dltech/atlas-client/settings'

export function SkillsToolbar({
  search,
  onSearchChange,
  period,
  onPeriodChange,
}: {
  search: string
  onSearchChange: (value: string) => void
  period: ESkillUsagePeriod
  onPeriodChange: (period: ESkillUsagePeriod) => void
}) {
  const handlePeriodChange = (values: string[]) => {
    const next = skillUsagePeriodOf(values[0] ?? '')
    if (next !== undefined) onPeriodChange(next)
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <InputGroup className="w-56">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Search skills"
          placeholder="Search skills…"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </InputGroup>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Usage</span>
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[period]}
          onValueChange={handlePeriodChange}
          aria-label="Usage period"
        >
          {SKILL_USAGE_PERIOD_OPTIONS.map((option) => (
            <ToggleGroupItem key={option.value} value={option.value}>
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}
