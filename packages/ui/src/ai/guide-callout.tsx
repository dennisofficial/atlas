import { InfoIcon, LightbulbIcon, TriangleAlertIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'

import { Alert, AlertDescription, AlertTitle } from '#components/alert'
import { cn } from '#lib/utils'

export enum EGuideCallout {
  Info = 'info',
  Warning = 'warning',
  Tip = 'tip',
}

export type GuideCalloutType = `${EGuideCallout}`

const TONE: Record<GuideCalloutType, { icon: ComponentType; label: string; className: string }> = {
  [EGuideCallout.Info]: { icon: InfoIcon, label: 'Note', className: 'text-foreground' },
  [EGuideCallout.Warning]: {
    icon: TriangleAlertIcon,
    label: 'Warning',
    className: 'text-warning',
  },
  [EGuideCallout.Tip]: { icon: LightbulbIcon, label: 'Tip', className: 'text-success' },
}

export interface GuideCalloutProps {
  type?: GuideCalloutType
  title?: string
  children?: ReactNode
  className?: string
}

export function GuideCallout({
  type = EGuideCallout.Info,
  title,
  children,
  className,
}: GuideCalloutProps) {
  const tone = TONE[type]
  const Icon = tone.icon
  return (
    <Alert className={cn(tone.className, className)}>
      <Icon />
      <AlertTitle>{title ?? tone.label}</AlertTitle>
      {children === undefined ? null : <AlertDescription>{children}</AlertDescription>}
    </Alert>
  )
}
