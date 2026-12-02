'use client'

import { FlameIcon } from 'lucide-react'

import { ESandboxType } from '@dltech/atlas-core'
import {
  SANDBOX_TYPE_DEFAULT_HINT,
  SANDBOX_TYPE_DEFAULT_LABEL,
  sandboxTypeHintOf,
  sandboxTypeLabelOf,
} from '@dltech/atlas-client/settings'
import { InputGroupButton } from '@dltech/atlas-ui/components/input-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@dltech/atlas-ui/components/tooltip'

export function SandboxTypeToggle({
  type,
  onToggle,
}: {
  type: ESandboxType | undefined
  onToggle: () => void
}) {
  const performance = type === ESandboxType.Performance
  const label = type === undefined ? SANDBOX_TYPE_DEFAULT_LABEL : sandboxTypeLabelOf(type)
  const hint = type === undefined ? SANDBOX_TYPE_DEFAULT_HINT : sandboxTypeHintOf(type)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <InputGroupButton
            size="sm"
            data-slot="sandbox-type"
            aria-label={hint}
            aria-pressed={performance}
            className={performance ? 'text-warning' : undefined}
            onClick={onToggle}
          />
        }
      >
        <FlameIcon aria-hidden className={performance ? 'fill-current' : undefined} />
        <span className="max-md:sr-only">{label}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{hint}</TooltipContent>
    </Tooltip>
  )
}
