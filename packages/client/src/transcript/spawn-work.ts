export type WorkSpan = { startedAt: string; endedAt?: string | undefined }

export type WorkInterval = { start: number; end: number }

type SpannedItem = {
  at?: string | undefined
  endedAt?: string | undefined
  spans?: readonly WorkSpan[] | undefined
}

const timeOf = (iso: string | undefined): number | undefined => {
  const time = iso === undefined ? Number.NaN : Date.parse(iso)
  return Number.isNaN(time) ? undefined : time
}

export const spawnSpansOf = (item: SpannedItem): readonly WorkSpan[] => {
  if (item.spans !== undefined) return item.spans
  if (item.at === undefined) return []
  return [{ startedAt: item.at, endedAt: item.endedAt }]
}

export function workIntervalsOf(args: {
  spans: readonly WorkSpan[]
  now: number
  running: boolean
}): WorkInterval[] {
  return args.spans.flatMap((span) => {
    const start = timeOf(span.startedAt)
    if (start === undefined) return []
    const open = span.endedAt === undefined
    const end = open ? (args.running ? args.now : undefined) : timeOf(span.endedAt)
    return end === undefined ? [] : [{ start, end: Math.max(start, end) }]
  })
}

export function coveredMsOf(intervals: readonly WorkInterval[]): number {
  const sorted = [...intervals].sort((left, right) => left.start - right.start)
  let covered = 0
  let reach = Number.NEGATIVE_INFINITY
  for (const interval of sorted) {
    const from = Math.max(interval.start, reach)
    if (interval.end > from) covered += interval.end - from
    reach = Math.max(reach, interval.end)
  }
  return covered
}

export function workRunStartOf(args: {
  spans: readonly WorkSpan[]
  at: string
}): string | undefined {
  const at = timeOf(args.at)
  if (at === undefined) return undefined
  const started = args.spans.filter((span) => (timeOf(span.startedAt) ?? Infinity) <= at)
  return started.at(-1)?.startedAt
}
