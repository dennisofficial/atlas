import type { RecordEvent } from '@dltech/atlas-core'

export enum EBackgroundRow {
  Work = 'work',
  Settled = 'settled',
  Message = 'message',
  Answer = 'answer',
  Footer = 'footer',
  Boundary = 'boundary',
  Dock = 'dock',
}

export type BackgroundRun<T> = {
  rows: T[]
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
  answer: undefined,
  running: false,
})

type BackgroundRows<T> = {
  rows: readonly T[]
  kindOf: (row: T) => EBackgroundRow
  running: boolean
}

const STANDALONE: ReadonlySet<EBackgroundRow> = new Set([
  EBackgroundRow.Dock,
  EBackgroundRow.Boundary,
  EBackgroundRow.Footer,
])

export function backgroundRunsOf<T>(args: BackgroundRows<T>): BackgroundRun<T>[] {
  const runs: BackgroundRun<T>[] = []
  let run = emptyRun<T>()
  let trailingMessage: T | undefined
  const flush = (tail: boolean) => {
    if (run.rows.length === 0) return
    run.running = tail && args.running && run.answer === undefined
    if (!run.running) run.answer ??= trailingMessage
    runs.push(run)
    run = emptyRun<T>()
    trailingMessage = undefined
  }

  for (const row of args.rows) {
    const kind = args.kindOf(row)
    const answered = run.answer !== undefined || trailingMessage !== undefined
    if (kind === EBackgroundRow.Footer && answered) {
      run.answer ??= trailingMessage
      run.rows.push(row)
      continue
    }
    if (kind === EBackgroundRow.Settled && answered) {
      run.rows.push(row)
      continue
    }
    if (STANDALONE.has(kind)) {
      flush(kind === EBackgroundRow.Dock)
      runs.push({ ...emptyRun<T>(), rows: [row] })
      continue
    }
    if (run.answer !== undefined) flush(false)
    if (kind === EBackgroundRow.Answer) run.answer = row
    trailingMessage = kind === EBackgroundRow.Message ? row : undefined
    run.rows.push(row)
  }
  flush(true)
  return runs
}
