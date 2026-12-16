'use client'

import { cn } from '@dltech/atlas-ui'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@dltech/atlas-ui/components/sheet'
import { ArrowLeft, ArrowRight, ChevronRight, FileText } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useRef, useState } from 'react'
import { markdownUrl } from '../markdown-url'
import { pagesOf, type Section } from '../navigation'
import { GuideNav } from './guide-nav'
import { productHref, productIcon } from './products'
import type { ShellPage, ShellTocItem } from './types'

export function Reader({
  sections,
  current,
  toc,
  children,
}: {
  sections: Section<ShellPage>[]
  current: string
  toc: ShellTocItem[]
  children: ReactNode
}) {
  const pages = pagesOf(sections)
  const index = pages.findIndex((item) => item.url === current)
  const page = pages[index]
  const product = page?.product ?? pages[0]?.product ?? ''
  const Icon = productIcon(product)
  const nav = <GuideNav key={current} sections={sections} current={current} product={product} />
  const previous = index > 0 ? pages[index - 1] : undefined
  const next = index >= 0 ? pages[index + 1] : undefined

  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-5 pt-9 pb-20 md:grid-cols-[224px_minmax(0,1fr)] md:px-10 md:pt-14 lg:gap-12 xl:grid-cols-[240px_minmax(0,1fr)_180px]">
      <aside className="hidden md:block">
        <div className="sticky top-24 max-h-[calc(100svh-7rem)] scroll-pt-12 overflow-y-auto pb-10">
          {nav}
        </div>
      </aside>
      <article key={current} className="min-w-0 motion-safe:animate-guide-in">
        <div className="mb-6 flex flex-wrap gap-2 md:hidden">
          <MobileSheet label="Pages" title="Pages">
            {nav}
          </MobileSheet>
          {toc.length > 0 && (
            <MobileSheet label="On this page" title="On this page">
              <TocList toc={toc} />
            </MobileSheet>
          )}
        </div>
        <div className="flex items-center justify-between gap-4 text-sm text-foreground/75">
          <div className="flex min-w-0 items-center gap-2">
            <Icon aria-hidden className="size-4 shrink-0" />
            <a className="hover:text-foreground" href={productHref(product)}>
              {product}
            </a>
            <span aria-hidden>/</span>
            <span className="truncate">{page?.title}</span>
          </div>
          <a
            className="flex shrink-0 items-center gap-1.5 hover:text-foreground"
            href={markdownUrl(current)}
          >
            <FileText aria-hidden className="size-3.5" />
            Markdown
          </a>
        </div>
        <h1 className="mt-4 mb-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {page?.title}
        </h1>
        {page?.description && page.product !== 'Agent SDK' && (
          <p className="mb-10 text-lg leading-7 text-foreground/75">{page.description}</p>
        )}
        <div className="min-w-0 wrap-anywhere">{children}</div>
        <nav
          aria-label="Pages"
          className="mt-16 flex items-start justify-between gap-6 border-t pt-6"
        >
          {previous && <PageLink page={previous} direction="previous" />}
          {next && <PageLink page={next} direction="next" />}
        </nav>
      </article>
      <aside className="hidden xl:block">
        <div className="sticky top-16 max-h-[calc(100svh-5rem)] overflow-y-auto pb-10 text-sm">
          <p className="mb-3 font-semibold">On this page</p>
          <TocList toc={toc} />
        </div>
      </aside>
    </div>
  )
}

function TocList({ toc }: { toc: ShellTocItem[] }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {toc.map((item) => (
        <li key={item.url}>
          <a
            href={item.url}
            className={cn(
              'block py-1.5 text-foreground/75 hover:text-foreground',
              item.depth > 2 && 'ps-3',
            )}
          >
            {item.title}
          </a>
        </li>
      ))}
    </ul>
  )
}

function PageLink({ page, direction }: { page: ShellPage; direction: 'previous' | 'next' }) {
  const next = direction === 'next'
  return (
    <Link
      href={page.url}
      className={cn(
        'group flex min-w-0 flex-col gap-1',
        next ? 'ml-auto items-end text-right' : 'items-start',
      )}
    >
      <span className="flex items-center gap-1 text-xs text-foreground/75">
        {next ? (
          <>
            Next <ArrowRight aria-hidden className="size-3.5" />
          </>
        ) : (
          <>
            <ArrowLeft aria-hidden className="size-3.5" /> Previous
          </>
        )}
      </span>
      <span className="font-medium group-hover:underline">{page.title}</span>
    </Link>
  )
}

function MobileSheet({
  label,
  title,
  children,
}: {
  label: string
  title: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm text-foreground/75 hover:text-foreground">
        {label}
        <ChevronRight aria-hidden className="size-3.5" />
      </SheetTrigger>
      <SheetContent
        side="left"
        initialFocus={titleRef}
        className="w-72 scroll-pt-12 overflow-y-auto"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a')) setOpen(false)
        }}
      >
        <SheetHeader>
          <SheetTitle ref={titleRef} tabIndex={-1} className="outline-none">
            {title}
          </SheetTitle>
        </SheetHeader>
        <div className="text-sm">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
