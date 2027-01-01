'use client'

import Link from 'next/link'
import { useId, useState } from 'react'

import {
  type BacklogAnswerChoice,
  backlogAnswerOf,
  NO_ANSWER,
  sessionToOpenOf,
} from '@dltech/atlas-client/backlog'
import { BACKLOG_NOTE_MAX } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { Label } from '@dltech/atlas-ui/components/label'
import { RadioGroup, RadioGroupItem } from '@dltech/atlas-ui/components/radio-group'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

import { relativeTime } from '@/features/settings/data/personal/relative-time'
import { sessionHref } from '@/features/shell/session-rows'

import { ANSWER_LABEL, EAnswerState } from './data/answer-latch'

const OWN_WORDS = 'own-words'
const OPTION_CLASS =
  'flex cursor-pointer items-start gap-2.5 rounded-lg border border-input px-3 py-2 text-sm font-normal leading-snug transition-colors hover:bg-muted/50 has-data-checked:border-foreground/40 has-data-checked:bg-muted'

export type BacklogAnswer = NonNullable<ReturnType<typeof backlogAnswerOf>>

const choiceValueOf = (index: number): string => `option-${index}`

export function BacklogDecisionCard({
  item,
  context,
  answerState,
  onAnswer,
  onOpenItem,
}: {
  item: BacklogItemSummary
  context?: string | undefined
  answerState: EAnswerState
  onAnswer: (answer: BacklogAnswer) => void
  onOpenItem?: (() => void) | undefined
}) {
  const id = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const [text, setText] = useState('')
  const { decision } = item
  if (decision === null) return null

  const closed = answerState !== EAnswerState.Open
  const option = decision.options.find((_option, index) => choiceValueOf(index) === picked) ?? null
  const choice: BacklogAnswerChoice = picked === null ? NO_ANSWER : { option, text }
  const answer = backlogAnswerOf({ decision, choice })
  const asker = item.sessions.asked
  const talkTo = asker?.sessionId ?? sessionToOpenOf(item)

  const handlePick = (value: unknown) => setPicked(String(value))
  const handleText = (event: React.ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value)
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (answer !== undefined) onAnswer(answer)
  }

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <header className="flex flex-col gap-1">
        <p className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
          {context === undefined ? null : <span className="shrink-0">{context}</span>}
          <span className="shrink-0 font-mono tabular-nums">#{item.number}</span>
          {onOpenItem === undefined ? (
            <span className="truncate">{item.title}</span>
          ) : (
            <button
              type="button"
              onClick={onOpenItem}
              className="truncate text-left outline-hidden hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.title}
            </button>
          )}
        </p>
        <h3 id={`${id}-question`} className="text-base font-medium leading-snug text-pretty">
          {decision.question}
        </h3>
        <p className="text-sm whitespace-pre-wrap text-pretty text-muted-foreground">
          {decision.why}
        </p>
      </header>
      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <RadioGroup
          aria-labelledby={`${id}-question`}
          value={picked}
          onValueChange={handlePick}
          disabled={closed}
        >
          {decision.options.map((label, index) => (
            <Label key={label} className={OPTION_CLASS}>
              <RadioGroupItem value={choiceValueOf(index)} className="mt-0.5" />
              <span className="min-w-0 flex-1 wrap-break-word">{label}</span>
              {label === decision.recommended ? (
                <span className="shrink-0 text-xs text-muted-foreground">Recommended</span>
              ) : null}
            </Label>
          ))}
          <Label className={OPTION_CLASS}>
            <RadioGroupItem value={OWN_WORDS} className="mt-0.5" />
            Something else
          </Label>
        </RadioGroup>
        {picked === null ? null : (
          <Textarea
            key={picked === OWN_WORDS ? OWN_WORDS : 'note'}
            aria-label={picked === OWN_WORDS ? 'Your answer' : 'Your note'}
            placeholder={
              picked === OWN_WORDS ? 'Answer in your own words' : 'Add a note, if you want'
            }
            value={text}
            onChange={handleText}
            disabled={closed}
            maxLength={BACKLOG_NOTE_MAX}
            autoFocus={picked === OWN_WORDS}
          />
        )}
        <footer className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 truncate text-xs text-muted-foreground">
            {asker === null ? 'Asked' : `${asker.title ?? 'A session'} asked`}{' '}
            {relativeTime({ from: decision.askedAt })}
          </p>
          <div className="flex items-center gap-2">
            {talkTo === undefined ? null : (
              <Button
                size="sm"
                variant="ghost"
                nativeButton={false}
                render={<Link href={sessionHref(talkTo)} />}
              >
                Open session
              </Button>
            )}
            <Button type="submit" size="sm" disabled={answer === undefined || closed}>
              {ANSWER_LABEL[answerState]}
            </Button>
          </div>
        </footer>
      </form>
    </article>
  )
}
