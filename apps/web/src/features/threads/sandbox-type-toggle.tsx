'use client'

import { FlameIcon } from 'lucide-react'

import { ESandboxType } from '@dltech/atlas-core'
import { sandboxTypeHintOf, sandboxTypeLabelOf } from '@dltech/atlas-client/settings'
import { InputGroupButton } from '@dltech/atlas-ui/components/input-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@dltech/atlas-ui/components/tooltip'

export function SandboxTypeToggle({
  type,
  onToggle,
}: {
  type: ESandboxType
  onToggle: () => void
}) {
  const performance = type === ESandboxType.Performance
  const hint = sandboxTypeHintOf(type)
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
        <span className="max-md:sr-only">{sandboxTypeLabelOf(type)}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{hint}</TooltipContent>
    </Tooltip>
  )
}
