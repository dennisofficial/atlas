'use client'

import { PencilLine } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useId, useState } from 'react'

import { backlogAnswerOf, sessionToOpenOf } from '@dltech/atlas-client/backlog'
import { BACKLOG_NOTE_MAX, type BacklogDecision } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

import { sessionHref } from '@/features/shell/session-rows'

import type { BacklogAnswer } from './backlog-decision-card'
import { ANSWER_LABEL, EAnswerState } from './data/answer-latch'

const ANSWER_BUTTON = 'h-auto min-h-8 whitespace-normal py-1 max-sm:min-h-11'

const optionsOf = ({ options, recommended }: BacklogDecision): readonly string[] =>
  options.toSorted((left, right) => Number(right === recommended) - Number(left === recommended))

function OwnWords({
  decision,
  answerState,
  onAnswer,
  onCancel,
}: {
  decision: BacklogDecision
  answerState: EAnswerState
  onAnswer: (answer: BacklogAnswer) => void
  onCancel: () => void
}) {
  const [text, setText] = useState('')
  const closed = answerState !== EAnswerState.Open
  const answer = backlogAnswerOf({ decision, choice: { option: null, text } })
  const handleText = (event: React.ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value)
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (answer !== undefined) onAnswer(answer)
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
      <Textarea
        autoFocus
        aria-label="Your answer"
        placeholder="Answer in your own words"
        value={text}
        onChange={handleText}
        disabled={closed}
        maxLength={BACKLOG_NOTE_MAX}
      />
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={answer === undefined || closed}>
          {ANSWER_LABEL[answerState]}
        </Button>
      </div>
    </form>
  )
}

export function BacklogDecisionButtons({
  item,
  context,
  trailing,
  answerState,
  onAnswer,
  onOpenItem,
}: {
  item: BacklogItemSummary
  context?: string | undefined
  trailing?: ReactNode
  answerState: EAnswerState
  onAnswer: (answer: BacklogAnswer) => void
  onOpenItem?: (() => void) | undefined
}) {
  const id = useId()
  const [writing, setWriting] = useState<boolean | null>(null)
  const { decision } = item
  if (decision === null) return null

  const talkTo = item.sessions.asked?.sessionId ?? sessionToOpenOf(item)
  const handleWrite = () => setWriting(true)
  const handleCancel = () => setWriting(false)
  const handlePick = (option: string) => () => {
    const answer = backlogAnswerOf({ decision, choice: { option, text: '' } })
    if (answer !== undefined) onAnswer(answer)
  }

  return (
    <article aria-labelledby={`${id}-question`} className="flex flex-col gap-4 p-4 sm:p-5">
      <header className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-xs text-foreground/70">
          <span className="min-w-0 truncate">{context}</span>
          {trailing}
        </div>
        <h3
          id={`${id}-question`}
          className="text-[17px] leading-6 font-medium tracking-tight text-pretty wrap-anywhere"
        >
          {decision.question}
        </h3>
        {onOpenItem === undefined ? null : (
          <button
            type="button"
            onClick={onOpenItem}
            className="w-fit max-w-full rounded-sm text-left text-foreground/75 outline-hidden wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            #{item.number} {item.title}
          </button>
        )}
        <p className="text-foreground/85 whitespace-pre-wrap wrap-anywhere">
          <span className="font-medium text-foreground">Recommendation:</span> {decision.why}
        </p>
      </header>
      {writing === true ? (
        <OwnWords
          decision={decision}
          answerState={answerState}
          onAnswer={onAnswer}
          onCancel={handleCancel}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-stretch">
          {optionsOf(decision).map((option) => {
            const recommended = option === decision.recommended
            return (
              <Button
                key={option}
                variant={recommended ? 'default' : 'outline'}
                className={ANSWER_BUTTON}
                disabled={answerState !== EAnswerState.Open}
                onClick={handlePick(option)}
              >
                {option}
                {recommended ? <span className="sr-only"> (recommended)</span> : null}
              </Button>
            )
          })}
          <Button
            variant="ghost"
            className={ANSWER_BUTTON}
            autoFocus={writing === false}
            onClick={handleWrite}
          >
            <PencilLine data-icon="inline-start" />
            Other answer
          </Button>
          {talkTo === undefined ? null : (
            <Button
              variant="ghost"
              className={`${ANSWER_BUTTON} sm:ms-auto`}
              nativeButton={false}
              render={<Link href={sessionHref(talkTo)} />}
            >
              Open session
            </Button>
          )}
        </div>
      )}
    </article>
  )
}
