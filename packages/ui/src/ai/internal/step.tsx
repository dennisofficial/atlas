'use client'

import { useState } from 'react'
import type { ReactNode } from 'react'

import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
} from '#components/trace'

import { StepLine, type StepLineProps } from './step-line'

export {
  EStepStatus,
  StatusIcon,
  StepLine,
  StepLink,
  summarizeStatus,
  traceStatusOf,
  type StatusIconProps,
  type StepLineProps,
  type StepLinkProps,
  type TraceStatus,
} from './step-line'

export interface StepProps extends StepLineProps {
  children?: ReactNode
  defaultOpen?: boolean
  autoOpen?: boolean
  keepMounted?: boolean
  contentClassName?: string
}

export function Step({
  children,
  defaultOpen,
  autoOpen,
  keepMounted,
  contentClassName,
  ...line
}: StepProps) {
  const [userOpen, setUserOpen] = useState<boolean>()
  const handleOpenChange = (open: boolean) => setUserOpen(open)

  if (children === undefined || children === null || children === false) {
    return <StepLine {...line} />
  }

  const body = (
    <>
      <TraceCollapsibleTrigger>
        <StepLine {...line} />
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent keepMounted={keepMounted} className={contentClassName}>
        {children}
      </TraceCollapsibleContent>
    </>
  )

  if (autoOpen === undefined) {
    return <TraceCollapsible defaultOpen={defaultOpen}>{body}</TraceCollapsible>
  }

  return (
    <TraceCollapsible open={userOpen ?? autoOpen} onOpenChange={handleOpenChange}>
      {body}
    </TraceCollapsible>
  )
}
