import type { RecordEvent } from '@dltech/atlas-core'

export enum EBackgroundRow {
  Work = 'work',
  Report = 'report',
  Card = 'card',
  Settled = 'settled',
  Message = 'message',
  Answer = 'answer',
  Footer = 'footer',
  Boundary = 'boundary',
  Dock = 'dock',
}

export type BackgroundRun<T> = {
  rows: T[]
  cards: T[]
  answer: T | undefined
  running: boolean
}

export function turnAnswerIdsOf(events: readonly RecordEvent[]): ReadonlySet<string> {
  const answers = new Set<string>()
  let last: string | undefined
  for (const event of events) {
    if (event.depth !== 0) continue
    if (event.type === 'turn-started') last = undefined
    if (
      event.type === 'assistant-said' &&
      event.parts.some((part) => part.type === 'text' && part.text.trim() !== '')
    ) {
      last = event.id
    }
    if (event.type !== 'turn-ended' || last === undefined) continue
    answers.add(last)
    last = undefined
  }
  return answers
}

const emptyRun = <T>(): BackgroundRun<T> => ({
  rows: [],
  cards: [],
  answer: undefined,
  running: false,
})

type BackgroundRows<T> = {
  rows: readonly T[]
  kindOf: (row: T) => EBackgroundRow
  agentsOf: (row: T) => readonly string[]
  running: boolean
}

function splitAtUnmatchedReports<T>(args: {
  source: BackgroundRows<T>
  run: BackgroundRun<T>
  reports: readonly T[]
}): BackgroundRun<T>[] {
  const { source, run, reports } = args
  const members = new Set(run.cards.flatMap(source.agentsOf))
  const unmatched = new Set(
    reports.filter((row) => !source.agentsOf(row).some((id) => members.has(id))),
  )
  if (unmatched.size === 0) return [run]
  return backgroundRunsOf({
    rows: run.rows,
    running: run.running,
    agentsOf: source.agentsOf,
    kindOf: (row) => (unmatched.has(row) ? EBackgroundRow.Boundary : source.kindOf(row)),
  })
}

export function backgroundRunsOf<T>(args: BackgroundRows<T>): BackgroundRun<T>[] {
  const runs: BackgroundRun<T>[] = []
  let run = emptyRun<T>()
  let reports: T[] = []
  let trailingMessage: T | undefined
  let late: T[] = []
  let lateAt = 0
  const admit = (row: T) => {
    if (args.kindOf(row) === EBackgroundRow.Card) run.cards.push(row)
    else reports.push(row)
  }
  const settleLate = () => {
    for (const row of late) admit(row)
    run.rows.splice(lateAt, 0, ...late)
    late = []
  }
  const flush = (tail: boolean) => {
    settleLate()
    if (run.rows.length === 0) return
    run.running = tail && args.running && run.answer === undefined
    if (!run.running) run.answer ??= trailingMessage
    if (reports.length === 0) runs.push(run)
    else {
      for (const group of splitAtUnmatchedReports({ source: args, run, reports })) runs.push(group)
      reports = []
    }
    run = emptyRun<T>()
    trailingMessage = undefined
  }

  for (const row of args.rows) {
    const kind = args.kindOf(row)
    if (
      kind === EBackgroundRow.Footer &&
      (run.answer !== undefined || trailingMessage !== undefined)
    ) {
      run.answer ??= trailingMessage
      run.rows.push(row)
      continue
    }
    if (
      kind === EBackgroundRow.Settled &&
      (run.answer !== undefined || trailingMessage !== undefined)
    ) {
      run.rows.push(row)
      continue
    }
    if (
      kind === EBackgroundRow.Dock ||
      kind === EBackgroundRow.Boundary ||
      kind === EBackgroundRow.Footer
    ) {
      flush(kind === EBackgroundRow.Dock)
      runs.push({ ...emptyRun<T>(), rows: [row] })
      continue
    }
    if (kind === EBackgroundRow.Card || kind === EBackgroundRow.Report) {
      if (run.answer !== undefined) {
        if (late.length === 0) lateAt = run.rows.length
        late.push(row)
        continue
      }
      admit(row)
      run.rows.push(row)
      continue
    }
    if (run.answer !== undefined) {
      const landedAfterAnswer = late
      late = []
      flush(false)
      for (const row of landedAfterAnswer) admit(row)
      run.rows.push(...landedAfterAnswer)
    }
    if (kind === EBackgroundRow.Answer) run.answer = row
    trailingMessage = kind === EBackgroundRow.Message ? row : undefined
    run.rows.push(row)
  }
  flush(true)
  return runs
}
