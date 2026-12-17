'use client'

import { SlidersHorizontal } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@dltech/atlas-ui/components/dropdown-menu'

import { SIDEBAR_DENSITY_CHOICES, SIDEBAR_DENSITY_TITLE } from '@dltech/atlas-client/stream'

import { useSidebarDensity } from './shell-density'

export function ShellDisplayOptions() {
  const { density, setDensity } = useSidebarDensity()
  const handleDensityChange = (value: unknown) => {
    const choice = SIDEBAR_DENSITY_CHOICES.find((candidate) => candidate.density === value)
    if (choice !== undefined) setDensity(choice.density)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Sidebar view options"
        render={<Button variant="ghost" size="icon-sm" className="shrink-0" />}
      >
        <SlidersHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{SIDEBAR_DENSITY_TITLE}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={density} onValueChange={handleDensityChange}>
            {SIDEBAR_DENSITY_CHOICES.map((choice) => (
              <DropdownMenuRadioItem key={choice.density} value={choice.density}>
                {choice.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
