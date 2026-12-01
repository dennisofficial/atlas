'use client'

import type { ReactElement } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '#components/tooltip'

export function PodOptionReason({
  reason,
  children,
}: {
  reason: string | undefined
  children: ReactElement
}) {
  if (reason === undefined) return children
  return (
    <Tooltip>
      <TooltipTrigger render={<div role="presentation" data-pod-option-reason />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="left">{reason}</TooltipContent>
    </Tooltip>
  )
}
