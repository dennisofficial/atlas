'use client'

import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'

import { SidebarTrigger } from '@dltech/atlas-ui/components/sidebar'
import { cn } from '@dltech/atlas-ui/lib/utils'

export type FactoryCrumb = { label: string; href?: string | undefined }

const CRUMB_LINK =
  'flex min-h-11 min-w-0 items-center rounded-md text-foreground/70 outline-hidden hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring'

export function FactoryFrame({
  crumbs,
  actions,
  headingCrumb = true,
  children,
}: {
  crumbs: readonly FactoryCrumb[]
  actions?: ReactNode
  headingCrumb?: boolean
  children: ReactNode
}) {
  return (
    <>
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-1 border-b border-border px-4 max-md:px-2">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm sm:gap-2">
          <SidebarTrigger
            aria-label="Open navigation"
            className="min-h-11 min-w-11 shrink-0 md:hidden"
          />
          {crumbs.map((crumb, index) => {
            const Last = headingCrumb && index === crumbs.length - 1 ? 'h1' : 'span'
            return (
              <Fragment key={`${crumb.label}:${index}`}>
                {index === 0 ? null : (
                  <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                {crumb.href === undefined ? (
                  <Last className="truncate font-medium">{crumb.label}</Last>
                ) : (
                  <Link href={crumb.href} className={CRUMB_LINK}>
                    <span className="truncate">{crumb.label}</span>
                  </Link>
                )}
              </Fragment>
            )
          })}
        </nav>
        {actions === undefined ? null : (
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">{actions}</div>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            'mx-auto flex w-full max-w-[800px] flex-col gap-7 px-4 py-6 text-sm sm:gap-8 sm:px-6 sm:py-9',
            'motion-reduce:[&_*]:transition-none motion-reduce:[&_button]:active:translate-y-0',
          )}
        >
          {children}
        </div>
      </div>
    </>
  )
}
