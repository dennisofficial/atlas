import { ESplitKind, type SplitPoint } from './split-window'

export const SPLIT_TIMEOUT_MS = 2_000

export const SPLIT_STATE_BUDGET_CHARS = 50_000

export const SPLIT_POINT_CHAR_LIMIT = 420

export const SPLIT_BATCH_SIZE = 8

const WHAT_ARRIVED: Readonly<Record<ESplitKind, string>> = {
  [ESplitKind.Message]: 'Operator',
  [ESplitKind.Turn]: 'The agent woke up',
  [ESplitKind.Notice]: 'Arrived while the agent worked',
  [ESplitKind.Step]: 'The agent went on to its next step',
}

const DETAIL_CHARS = { lastRequest: 700, before: 1_800, arrived: 1_200, next: 500 } as const

const STATE_HEAD = 'The state is an outline of a coding session: numbered points, oldest first.'

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim()

export function excerptOf(text: string, limit: number): string {
  const flatText = flat(text)
  if (flatText.length <= limit) return flatText
  const head = Math.floor(limit * 0.55)
  const tail = Math.floor(limit * 0.4)
  return `${flatText.slice(0, head)} … ${flatText.slice(-tail)}`
}

const pointLine = (point: SplitPoint, label: number, limit: number): string =>
  [
    `[${label}]`,
    `Agent, just before: ${point.before === '' ? '(nothing)' : excerptOf(point.before, limit)}`,
    `${WHAT_ARRIVED[point.kind]}${point.arrived === '' ? '.' : `: ${excerptOf(point.arrived, limit)}`}`,
  ].join('\n')

const POINT_OVERHEAD_CHARS = 80

const pointLimitOf = (count: number): number =>
  Math.max(
    40,
    Math.min(
      SPLIT_POINT_CHAR_LIMIT,
      Math.floor((SPLIT_STATE_BUDGET_CHARS / count - POINT_OVERHEAD_CHARS) / 2),
    ),
  )

export function splitStateOf(points: readonly SplitPoint[]): string {
  if (points.length === 0) return STATE_HEAD
  const limit = pointLimitOf(points.length)
  const lines = points.map((point) => pointLine(point, point.label, limit))
  return [`${STATE_HEAD}`, ...lines].join('\n\n')
}

const pointDetail = (point: SplitPoint): string =>
  [
    `Point [${point.label}] in full.`,
    `Last operator request before it: ${point.lastRequest === '' ? '(none)' : excerptOf(point.lastRequest, DETAIL_CHARS.lastRequest)}`,
    `Agent, just before: ${point.before === '' ? '(nothing)' : excerptOf(point.before, DETAIL_CHARS.before)}`,
    `${WHAT_ARRIVED[point.kind]}: ${point.arrived === '' ? '(no message)' : excerptOf(point.arrived, DETAIL_CHARS.arrived)}`,
    `What the agent said next: ${point.next === '' ? '(nothing)' : excerptOf(point.next, DETAIL_CHARS.next)}`,
  ].join('\n')

export const SPLIT_START_QUESTION = (label: number): string =>
  `Does a new piece of work start at point [${label}]: a different feature, task or goal, or a new phase such as going from planning to building? Answer false when it continues, corrects, approves, tests or asks about the work just before it.`

export const SPLIT_SETTLED_QUESTION = (label: number): string =>
  `Is the work before point [${label}] finished or settled, so that the agent could go on from point [${label}] with only a summary of everything before it, plus its own last reply word for word? Answer false when that work is still in progress or being checked.`

export type SplitQuestion = { type: 'noul'; instructions: string }

export function splitQuestionsOf(args: {
  points: readonly SplitPoint[]
  state: string
}): Record<string, SplitQuestion> {
  return Object.fromEntries(
    args.points.flatMap((point) => {
      const detail = pointDetail(point)
      const instructionsOf = (question: string): string =>
        `${args.state}\n\n${question}\n\n${detail}`
      return [
        [
          `start_${point.seq}`,
          {
            type: 'noul' as const,
            instructions: instructionsOf(SPLIT_START_QUESTION(point.label)),
          },
        ],
        [
          `settled_${point.seq}`,
          {
            type: 'noul' as const,
            instructions: instructionsOf(SPLIT_SETTLED_QUESTION(point.label)),
          },
        ],
      ]
    }),
  )
}

export function splitBatchesOf<T>(items: readonly T[], size = SPLIT_BATCH_SIZE): T[][] {
  const batches: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size))
  }
  return batches
}
