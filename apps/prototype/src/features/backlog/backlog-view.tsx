'use client'

import { ArrowLeftIcon, ListTodoIcon, PlusIcon } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import type { ReactNode } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Label } from '@dltech/atlas-ui/components/label'
import { RadioGroup, RadioGroupItem } from '@dltech/atlas-ui/components/radio-group'

import { usePrototype } from '@/proto/use-prototype'

import {
  BACKLOG_CLOSED,
  BACKLOG_OPEN,
  BACKLOG_QUESTIONS,
  type BacklogQuestion,
  type BacklogRowItem,
} from './fixtures/backlog'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">{title}</h2>
      {children}
    </section>
  )
}

function QuestionCard({ item }: { item: BacklogQuestion }) {
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <header className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">
          <span className="font-mono">#{item.number}</span> {item.title}
        </p>
        <h3 className="text-base font-medium">{item.question}</h3>
        <p className="text-sm text-muted-foreground">{item.why}</p>
      </header>
      <RadioGroup aria-label={item.question}>
        {[...item.options, 'Something else'].map((option) => (
          <Label
            key={option}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-input px-3 py-2 text-sm font-normal has-data-checked:border-foreground/40 has-data-checked:bg-muted"
          >
            <RadioGroupItem value={option} className="mt-0.5" />
            <span className="min-w-0 flex-1">{option}</span>
            {option === item.recommended ? (
              <span className="text-xs text-muted-foreground">Recommended</span>
            ) : null}
          </Label>
        ))}
      </RadioGroup>
      <footer className="flex items-center justify-between gap-2">
        <p className="truncate text-xs text-muted-foreground">{item.asker} asked</p>
        <Button size="sm">Answer</Button>
      </footer>
    </article>
  )
}

function Rows({ items }: { items: readonly BacklogRowItem[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
      {items.map((item) => (
        <li key={item.number} className="flex items-start gap-2 px-3 py-2.5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-sm font-medium">
              <span className="mr-2 font-mono text-xs font-normal text-muted-foreground">
                #{item.number}
              </span>
              {item.title}
            </p>
            <p className="truncate text-xs text-muted-foreground">{item.meta}</p>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">{item.state}</span>
        </li>
      ))}
    </ul>
  )
}

function NothingOpen() {
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ListTodoIcon />
        </EmptyMedia>
        <EmptyTitle>Nothing open in the backlog</EmptyTitle>
        <EmptyDescription>
          You and your agents share this list. Agents add what they find, take items to work on, and
          ask you here when they need a decision.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm">Add item</Button>
      </EmptyContent>
    </Empty>
  )
}

export function BacklogView() {
  const { projectId } = useParams<{ projectId: string }>()
  const { state } = usePrototype({
    state: { type: 'select', label: 'State', options: ['items', 'empty'], default: 'items' },
  })
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-7 sm:py-12">
        <Link
          href="/projects"
          className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden /> All projects
        </Link>
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate text-xl font-medium tracking-tight">
            {projectId}
            <span className="ml-2 text-sm font-normal text-muted-foreground">Backlog</span>
          </h1>
          <Button size="sm">
            <PlusIcon data-icon="inline-start" /> Add item
          </Button>
        </div>
        {state === 'empty' ? (
          <NothingOpen />
        ) : (
          <>
            <Group title="Needs your decision">
              {BACKLOG_QUESTIONS.map((item) => (
                <QuestionCard key={item.number} item={item} />
              ))}
            </Group>
            <Group title="Open">
              <Rows items={BACKLOG_OPEN} />
            </Group>
            <Group title="Shipped and dropped">
              <Rows items={BACKLOG_CLOSED} />
            </Group>
          </>
        )}
      </div>
    </div>
  )
}
