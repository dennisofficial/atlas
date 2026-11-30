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

const CONTEXT_LOADED = 'loaded the model context'

const contextLoadOf = (line: string): StepLaps | undefined => {
  if (!line.includes(CONTEXT_LOADED)) return undefined
  try {
    const entry = JSON.parse(line.trim()) as { message?: string; data?: Record<string, unknown> }
    if (entry.message !== CONTEXT_LOADED || entry.data === undefined) return undefined
    return Object.fromEntries(
      Object.entries(entry.data).flatMap(([key, value]) =>
        typeof value === 'number' ? [[`contextLoad.${key.replace(/Ms$/, '')}`, value]] : [],
      ),
    )
  } catch {
    return undefined
  }
}

const loadsBeforeFirstSteps = (lines: readonly string[]): (StepLaps | undefined)[] => {
  const loads: (StepLaps | undefined)[] = []
  let pending: StepLaps | undefined
  for (const line of lines) {
    pending = contextLoadOf(line) ?? pending
    const span = spanOf(line)
    if (span?.span !== 'context.prepare' || span.step !== 0) continue
    loads.push(pending)
    pending = undefined
  }
  return loads
}

export const stepLapsOf = (lines: readonly string[]): StepLaps[] => {
  const spans = lines.flatMap((line) => spanOf(line) ?? [])
  const loads = loadsBeforeFirstSteps(lines)
  return spans
    .filter((span) => span.span === 'context.prepare' && span.step === 0)
    .map((prepare, index) => {
      const hooks = spans.findLast(
        (span) => span.span === 'turn.hooks' && span.startedAt <= prepare.startedAt,
      )
      const turn = spans.findLast(
        (span) =>
          span.span === 'turn' && span.parent === undefined && span.startedAt <= prepare.startedAt,
      )
      const model = spans.find(
        (span) => span.span === 'model.call' && span.startedAt >= prepare.startedAt,
      )
      return {
        ...loads[index],
        ...(turn === undefined ? {} : suffixed({ prefix: 'turn', span: turn })),
        ...(hooks === undefined ? {} : { 'turnHooks.total': hooks.ms }),
        ...(hooks === undefined ? {} : hookLaps({ spans, within: hooks })),
        'prepare.total': prepare.ms,
        ...suffixed({ prefix: 'prepare', span: prepare }),
        ...hookLaps({ spans, within: prepare }),
        ...(model === undefined ? {} : suffixed({ prefix: 'model', span: model })),
      }
    })
}
