'use client'

import { cn } from '@dltech/atlas-ui'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@dltech/atlas-ui/components/collapsible'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { ArrowUpRight, ChevronRight, ListFilter, X } from 'lucide-react'
import Link, { useLinkStatus } from 'next/link'
import { useRef, useState } from 'react'
import type { Section } from '../navigation'
import { resourceFor } from './products'
import type { ShellPage } from './types'

const feedback =
  'rounded-lg transition-[background-color,color,scale] duration-150 ease-out hover:bg-foreground/5 hover:text-foreground active:bg-foreground/10 active:duration-75 motion-safe:active:scale-[0.985] motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'
const heading = 'mb-1.5 px-2.5 text-xs font-medium text-foreground/60'

type Props = { sections: Section<ShellPage>[]; current: string }

export function GuideNav({ sections, current, product }: Props & { product: string }) {
  const [filter, setFilter] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const query = filter.trim().toLowerCase()
  const resource = resourceFor(product)

  function handleClear() {
    setFilter('')
    input.current?.focus()
  }

  return (
    <nav aria-label="Guide pages" className="text-sm">
      <div className="sticky top-0 z-10 bg-popover p-1 pb-3 md:bg-background">
        <InputGroup>
          <InputGroupInput
            ref={input}
            aria-label="Filter pages"
            placeholder="Filter pages"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !filter) return
              event.stopPropagation()
              handleClear()
            }}
          />
          <InputGroupAddon>
            <ListFilter aria-hidden />
          </InputGroupAddon>
          {filter && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton aria-label="Clear filter" onClick={handleClear}>
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      </div>
      {query ? (
        <FilteredPages sections={sections} current={current} query={query} onClear={handleClear} />
      ) : (
        <div className="flex flex-col gap-5 pt-1.5">
          {sections.map(({ title, groups, resources }) => (
            <section key={title} className={cn(resources && 'border-t pt-4')}>
              <h2 className={heading}>{title}</h2>
              {groups.map(({ topic, pages }) =>
                topic ? (
                  <Topic key={topic} title={topic} pages={pages} current={current} />
                ) : (
                  <PageList key={pages[0]?.url} pages={pages} current={current} />
                ),
              )}
              {resources && (
                <a
                  className={cn(
                    feedback,
                    'flex items-center gap-1.5 px-2.5 py-2 text-foreground/75',
                  )}
                  href={resource.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  {resource.label}
                  <ArrowUpRight aria-hidden className="size-3.5" />
                </a>
              )}
            </section>
          ))}
        </div>
      )}
    </nav>
  )
}

function FilteredPages({
  sections,
  current,
  query,
  onClear,
}: Props & { query: string; onClear: () => void }) {
  const results = sections.flatMap(({ title, groups }) =>
    groups.flatMap(({ topic, pages }) => {
      const matches = pages.filter(({ title: name, label }) =>
        [title, topic, name, label].some((value) => value?.toLowerCase().includes(query)),
      )
      return matches.length ? [{ heading: topic ?? title, pages: matches }] : []
    }),
  )
  return (
    <section aria-label="Filtered pages" className="flex flex-col gap-4 pt-2">
      {results.map((result) => (
        <div key={result.pages[0]?.url}>
          <h2 className={heading}>{result.heading}</h2>
          <PageList pages={result.pages} current={current} />
        </div>
      ))}
      {!results.length && (
        <p role="status" className="px-2.5 text-foreground/75">
          No matching pages.{' '}
          <button type="button" onClick={onClear} className="cursor-pointer underline">
            Clear filter
          </button>
        </p>
      )}
    </section>
  )
}

type ListProps = { pages: ShellPage[]; current: string }

function Topic({ title, pages, current }: ListProps & { title: string }) {
  return (
    <Collapsible defaultOpen={pages.some((page) => page.url === current)}>
      <CollapsibleTrigger
        className={cn(
          feedback,
          'group flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-start font-medium text-foreground/90',
        )}
      >
        {title}
        <ChevronRight
          aria-hidden
          className="size-3.5 shrink-0 text-foreground/60 transition-transform duration-200 ease-out group-aria-expanded:rotate-90 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent
        keepMounted
        className="h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none"
      >
        <div className="ms-3 border-s ps-2">
          <PageList pages={pages} current={current} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function PageList({ pages, current }: ListProps) {
  return (
    <div className="flex flex-col gap-0.5">
      {pages.map((page) => (
        <Link
          key={page.url}
          href={page.url}
          aria-current={page.url === current ? 'page' : undefined}
          className={cn(
            feedback,
            'flex min-h-9 items-center px-2.5 py-1.5 text-foreground/75 aria-[current=page]:bg-foreground/10 aria-[current=page]:font-medium aria-[current=page]:text-foreground has-data-pending:bg-foreground/10 md:min-h-8',
          )}
        >
          <PageLabel label={page.label ?? page.title} />
        </Link>
      ))}
    </div>
  )
}

function PageLabel({ label }: { label: string }) {
  const { pending } = useLinkStatus()
  return <span data-pending={pending || undefined}>{label}</span>
}
