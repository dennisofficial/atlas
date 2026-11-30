import { SPAN_LOG_MESSAGE } from '../../src/agent/testing/rig-tracer'

type SpanLine = {
  span: string
  parent?: string
  startedAt: number
  ms: number
  hook?: string
  step?: number
  [attribute: string]: unknown
}

export type StepLaps = Record<string, number>

const spanOf = (line: string): SpanLine | undefined => {
  if (!line.includes(SPAN_LOG_MESSAGE)) return undefined
  try {
    const entry = JSON.parse(line.trim()) as { message?: string; data?: SpanLine }
    return entry.message === SPAN_LOG_MESSAGE ? entry.data : undefined
  } catch {
    return undefined
  }
}

const suffixed = (args: { prefix: string; span: SpanLine; skip?: readonly string[] }): StepLaps =>
  Object.fromEntries(
    Object.entries(args.span).flatMap(([key, value]) =>
      key.endsWith('Ms') && typeof value === 'number' && !args.skip?.includes(key)
        ? [[`${args.prefix}.${key.slice(0, -2)}`, value]]
        : [],
    ),
  )

const hookLaps = (args: { spans: readonly SpanLine[]; within: SpanLine }): StepLaps =>
  Object.fromEntries(
    args.spans
      .filter(
        (span) =>
          span.span === 'hook' &&
          span.parent === args.within.span &&
          span.startedAt >= args.within.startedAt &&
          span.startedAt <= args.within.startedAt + args.within.ms,
      )
      .map((span) => [
        `${args.within.span === 'turn.hooks' ? 'turnHook' : 'beforeStep'}.${span.hook}`,
        span.ms,
      ]),
  )

export const stepLapsOf = (lines: readonly string[]): StepLaps[] => {
  const spans = lines.flatMap((line) => spanOf(line) ?? [])
  return spans
    .filter((span) => span.span === 'context.prepare' && span.step === 0)
    .map((prepare) => {
      const hooks = spans.findLast(
        (span) => span.span === 'turn.hooks' && span.startedAt <= prepare.startedAt,
      )
      const model = spans.find(
        (span) => span.span === 'model.call' && span.startedAt >= prepare.startedAt,
      )
      return {
        ...(hooks === undefined ? {} : { 'turnHooks.total': hooks.ms }),
        ...(hooks === undefined ? {} : hookLaps({ spans, within: hooks })),
        'prepare.total': prepare.ms,
        ...suffixed({ prefix: 'prepare', span: prepare }),
        ...hookLaps({ spans, within: prepare }),
        ...(model === undefined ? {} : suffixed({ prefix: 'model', span: model })),
      }
    })
}
