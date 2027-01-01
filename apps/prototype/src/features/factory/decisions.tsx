import {
  Check,
  ChevronDown,
  ChevronRight,
  MessageCircleQuestion,
  PencilLine,
  Play,
} from 'lucide-react'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import { Textarea } from '@dltech/atlas-ui/components/textarea'
import { cn } from '@dltech/atlas-ui/lib/utils'
import type { Project, Question, Task } from './fixtures/factories'
import { clickable } from './navigation'

function Response({ question, submit }: { question: Question; submit: (answer: string) => void }) {
  const [writing, setWriting] = useState(false)
  const [answer, setAnswer] = useState('')
  if (writing)
    return (
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (answer.trim()) submit(answer.trim())
        }}
      >
        <Textarea
          ref={(node) => {
            node?.focus()
          }}
          aria-label="Your answer"
          placeholder="What should the next run do?"
          value={answer}
          onChange={(event) => setAnswer(event.currentTarget.value)}
        />
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setWriting(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!answer.trim()}>
            Save answer
          </Button>
        </div>
      </form>
    )
  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-stretch">
      <Button onClick={() => submit(question.suggested)}>{question.suggested}</Button>
      <Button variant="outline" onClick={() => submit(question.alternative)}>
        {question.alternative}
      </Button>
      <Button variant="ghost" onClick={() => setWriting(true)}>
        <PencilLine data-icon="inline-start" />
        Other answer
      </Button>
    </div>
  )
}

export function Decisions({
  project,
  change,
  questions,
  initial,
}: {
  project: Project
  change: (next: Project) => void
  questions: Question[]
  initial?: Question
}) {
  const [open, setOpen] = useState(initial?.title)
  const [started, setStarted] = useState<string>()
  const [last, setLast] = useState<string>()
  const pending = questions.filter((q) => !q.answer)
  const active = pending.find((q) => q.title === open) ?? pending[0]
  const saved = questions.find((q) => q.title === last && q.answer)
  const full = project.tasks.filter((t) => t.session && !t.dropped).length >= project.settings.limit
  const handleAnswer = (question: Question) => (answer?: string) => {
    const item: Task = {
      job: question.job,
      title: question.task,
      detail: question.context,
      history: [`You answered: ${answer}`],
    }
    const tasks = answer
      ? [...project.tasks, item]
      : project.tasks.filter((t) => t.title !== item.title)
    const updated = project.questions.map((q) => (q === question ? { ...q, answer } : q))
    change({ ...project, tasks, questions: updated })
    setStarted(undefined)
    setLast(question.title)
    if (!answer) setOpen(question.title)
  }
  const handleStart = (question: Question) => {
    const tasks = project.tasks.map((task) =>
      task.title === question.task ? { ...task, session: `${question.job} follow-up` } : task,
    )
    change({ ...project, tasks })
    setStarted(question.task)
    setLast(undefined)
  }
  if (!active && !saved)
    return started ? (
      <p aria-live="polite" className="flex items-center gap-2">
        <Check className="size-4 text-success" />
        Session started: {started}
      </p>
    ) : null
  return (
    <section className="flex flex-col gap-3">
      {active && (
        <h2 className="flex items-center gap-2 font-medium">
          <MessageCircleQuestion className="size-4 text-warning" />
          {pending.length} {pending.length === 1 ? 'decision' : 'decisions'} waiting
        </h2>
      )}
      {pending.length > 0 && (
        <div className="divide-y rounded-xl border bg-card/35">
          {pending.map((question) => (
            <div key={question.title}>
              {question === active ? (
                <div className="flex flex-col gap-4 p-4 sm:p-5">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs text-foreground/70">
                      <span>{question.job}</span>
                      {pending.length > 1 && <ChevronDown aria-hidden className="size-4" />}
                    </div>
                    <h3 className="text-[17px] leading-6 font-medium tracking-tight">
                      {question.title}
                    </h3>
                    <p className="text-foreground/75">{question.context}</p>
                    <p className="text-foreground/85">
                      <span className="font-medium text-foreground">Recommendation:</span>{' '}
                      {question.reason}
                    </p>
                  </div>
                  <Response question={question} submit={handleAnswer(question)} />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen(question.title)}
                  className={cn(
                    clickable,
                    'flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-start sm:px-5',
                  )}
                >
                  <span>{question.title}</span>
                  <ChevronRight className="size-4 shrink-0 text-foreground/70" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div aria-live="polite" className="flex flex-wrap items-center gap-2 empty:hidden">
        {started && (
          <span className="flex items-center gap-2">
            <Check className="size-4 text-success" />
            Session started: {started}
          </span>
        )}
        {saved && (
          <>
            <div className="me-auto flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-success" />
              <span className="wrap-anywhere">Saved for the next run: {saved.answer}</span>
            </div>
            <Button variant="ghost" onClick={() => handleAnswer(saved)(undefined)}>
              Undo
            </Button>
            {full ? (
              <span className="text-xs text-foreground/70">Open work limit reached</span>
            ) : (
              <Button variant="outline" onClick={() => handleStart(saved)}>
                <Play data-icon="inline-start" />
                Start session now
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
