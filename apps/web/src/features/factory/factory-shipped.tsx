'use client'

import { GitMerge } from 'lucide-react'
import Link from 'next/link'

import { backlogPullRequestUrlOf, sessionToOpenOf } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { relativeTime } from '@/features/settings/data/personal/relative-time'
import { sessionHref } from '@/features/shell/session-rows'

const TITLE_CLASS =
  'min-w-0 flex-1 rounded-sm text-start outline-hidden wrap-anywhere after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring'

export function FactoryShipped({
  items,
  total,
  sinceVisit,
  onOpenItem,
}: {
  items: readonly BacklogItemSummary[]
  total: number
  sinceVisit: boolean
  onOpenItem: (item: BacklogItemSummary) => void
}) {
  if (items.length === 0) return null
  const title = sinceVisit ? 'Shipped since your last visit' : 'Shipped'
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h2 className="font-medium">{title}</h2>
      <ul>
        {items.map((item) => {
          const sessionId = sessionToOpenOf(item)
          return (
            <li
              key={`${item.projectId}:${item.number}`}
              className="relative flex min-h-9 items-center gap-3 rounded-md py-1.5 hover:bg-secondary max-md:min-h-11"
            >
              <GitMerge aria-hidden className="size-4 shrink-0 text-pr-merged" />
              {sessionId === undefined ? (
                <button type="button" className={TITLE_CLASS} onClick={() => onOpenItem(item)}>
                  {item.title}
                </button>
              ) : (
                <Link href={sessionHref(sessionId)} className={TITLE_CLASS}>
                  {item.title}
                </Link>
              )}
              {item.pullRequest === null ? null : (
                <a
                  href={backlogPullRequestUrlOf(item.pullRequest)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Pull request #${item.pullRequest.number} on GitHub`}
                  className="relative z-10 shrink-0 rounded-sm text-[13px] text-foreground/75 tabular-nums outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  #{item.pullRequest.number}
                </a>
              )}
              {item.closedAt === null ? null : (
                <time
                  dateTime={item.closedAt}
                  className="hidden w-14 shrink-0 text-end text-xs text-foreground/70 sm:block"
                >
                  {relativeTime({ from: item.closedAt })}
                </time>
              )}
            </li>
          )
        })}
      </ul>
      {total > items.length ? (
        <p className="text-xs text-muted-foreground">
          These are the latest {items.length} of {total}.
        </p>
      ) : null}
    </section>
  )
}
