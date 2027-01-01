'use client'

import { ChevronDown, ChevronRight, CircleCheck, MessageCircleQuestion } from 'lucide-react'
import { useState } from 'react'

import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { BacklogDecision, EDecisionLook } from '@/features/backlog/backlog-decision'

export const decisionKeyOf = (item: BacklogItemSummary): string =>
  `${item.projectId}:${item.number}:${item.decision?.askedAt ?? ''}`

export type FactoryDecisionEntry = {
  item: BacklogItemSummary
  eyebrow: string | undefined
  label: string | undefined
}

const ROW_CLASS =
  'flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-start outline-hidden hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5'

export function FactoryDecisionList({
  entries,
  startsOpen,
  onOpenItem,
}: {
  entries: readonly FactoryDecisionEntry[]
  startsOpen: boolean
  onOpenItem: (item: BacklogItemSummary) => void
}) {
  const [opened, setOpened] = useState<string | null | undefined>(undefined)
  if (entries.length === 0) return null
  const chosen =
    entries.find((entry) => decisionKeyOf(entry.item) === opened) ??
    (startsOpen ? entries[0] : undefined)
  const activeKey = opened === null || chosen === undefined ? undefined : decisionKeyOf(chosen.item)
  const collapsible = !startsOpen || entries.length > 1

  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/35">
      {entries.map(({ item, eyebrow, label }) => {
        const key = decisionKeyOf(item)
        const question = item.decision?.question ?? item.title
        if (key !== activeKey) {
          return (
            <li key={key}>
              <button
                type="button"
                aria-expanded={false}
                className={ROW_CLASS}
                onClick={() => setOpened(key)}
              >
                <span className="flex min-w-0 flex-col gap-1">
                  {eyebrow === undefined ? null : (
                    <span className="text-xs text-foreground/70">{eyebrow}</span>
                  )}
                  <span className="font-medium wrap-anywhere">{question}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-foreground/70" />
              </button>
            </li>
          )
        }
        return (
          <li key={key}>
            <BacklogDecision
              item={item}
              context={label}
              look={EDecisionLook.Buttons}
              onOpenItem={() => onOpenItem(item)}
              trailing={
                collapsible ? (
                  <button
                    type="button"
                    aria-expanded
                    aria-label="Collapse decision"
                    className="-m-2 flex size-8 items-center justify-center rounded-md outline-hidden hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring max-md:size-11"
                    onClick={() => setOpened(null)}
                  >
                    <ChevronDown aria-hidden className="size-4" />
                  </button>
                ) : null
              }
            />
          </li>
        )
      })}
    </ul>
  )
}

export function DecisionsHeading({ count, title }: { count: number; title: string }) {
  const Icon = count > 0 ? MessageCircleQuestion : CircleCheck
  return (
    <h2 className="flex items-center gap-2 font-medium">
      <Icon aria-hidden className={`size-4 ${count > 0 ? 'text-warning' : 'text-success'}`} />
      {title}
    </h2>
  )
}
