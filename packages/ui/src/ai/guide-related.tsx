import { ArrowUpRightIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'

import { Card } from '#components/card'
import { cn } from '#lib/utils'

export interface GuideRelatedCardProps {
  href: string
  title: string
  description?: string
  icon?: ComponentType<{ className?: string }>
}

export function GuideRelatedCard({ href, title, description, icon: Icon }: GuideRelatedCardProps) {
  return (
    <Card size="sm">
      <a
        data-slot="guide-related-card"
        href={href}
        className="flex flex-col gap-1.5 text-foreground no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <span className="flex items-center gap-2 font-medium">
          {Icon === undefined ? null : <Icon className="size-4 text-muted-foreground" />}
          {title}
          <ArrowUpRightIcon className="ms-auto size-3.5 text-muted-foreground" />
        </span>
        {description === undefined ? null : (
          <span className="text-sm text-muted-foreground">{description}</span>
        )}
      </a>
    </Card>
  )
}

export interface GuideRelatedProps {
  title?: string
  children: ReactNode
  className?: string
}

export function GuideRelated({ title, children, className }: GuideRelatedProps) {
  return (
    <section data-slot="guide-related" className={cn('flex flex-col gap-3', className)}>
      {title === undefined ? null : (
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
      )}
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  )
}
