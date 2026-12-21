'use client'

import type { ReactNode } from 'react'
import { CircleCheckIcon, CircleIcon, CircleXIcon, LoaderCircleIcon } from 'lucide-react'

import { TraceDescription, TraceIcon, TraceLine, TraceTitle } from '#components/trace'

export enum EStepStatus {
  Pending = 'pending',
  Running = 'running',
  Done = 'done',
  Error = 'error',
}

export type TraceStatus = 'running' | 'error' | 'pending' | undefined

export function traceStatusOf(status: EStepStatus | undefined): TraceStatus {
  if (status === EStepStatus.Running) return 'running'
  if (status === EStepStatus.Error) return 'error'
  if (status === EStepStatus.Pending) return 'pending'
  return undefined
}

export function summarizeStatus(statuses: EStepStatus[]): EStepStatus {
  if (statuses.includes(EStepStatus.Running)) return EStepStatus.Running
  if (statuses.includes(EStepStatus.Error)) return EStepStatus.Error
  return EStepStatus.Done
}

export interface StatusIconProps {
  status: EStepStatus | undefined
  doneIcon?: ReactNode
}

export function StatusIcon({ status, doneIcon }: StatusIconProps) {
  if (status === EStepStatus.Running) {
    return <LoaderCircleIcon className="animate-spin" />
  }
  if (status === EStepStatus.Error) return <CircleXIcon />
  if (status === EStepStatus.Pending) return <CircleIcon />
  return doneIcon ?? <CircleCheckIcon />
}

export interface StepLineProps {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  status?: TraceStatus
  trailing?: ReactNode
}

export function StepLine({ icon, title, description, status, trailing }: StepLineProps) {
  return (
    <TraceLine {...(status === undefined ? {} : { status })}>
      {icon ? <TraceIcon>{icon}</TraceIcon> : null}
      <TraceTitle>{title}</TraceTitle>
      {description ? (
        <TraceDescription className="min-w-0 flex-1 truncate">{description}</TraceDescription>
      ) : null}
      {trailing ? <TraceIcon className="w-auto">{trailing}</TraceIcon> : null}
    </TraceLine>
  )
}

export interface StepLinkProps extends StepLineProps {
  href: string
}

export function StepLink({ href, ...line }: StepLinkProps) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      <StepLine {...line} />
    </a>
  )
}
