import { createRequire } from 'node:module'

import type { Exception } from '@opentelemetry/api'

import {
  ESpan,
  NULL_SPAN_HANDLE,
  TracePort,
  type ESpanMark,
  type SpanFields,
  type SpanHandle,
  type SpanRequest,
} from '../trace/trace.port'

type OtelApi = typeof import('@opentelemetry/api')

type AttributeValue = string | number | boolean | readonly (string | number | boolean)[]

const TRACER_NAME = 'atlas-agent'

const SPAN_NAMES: Partial<Record<ESpan, string>> = {
  [ESpan.Turn]: 'invoke_agent',
  [ESpan.ModelCall]: 'chat',
  [ESpan.Tool]: 'execute_tool',
}

const OPERATION_NAMES: Partial<Record<ESpan, string>> = {
  [ESpan.Turn]: 'invoke_agent',
  [ESpan.ModelCall]: 'chat',
  [ESpan.Tool]: 'execute_tool',
}

export const loadOtelApi = (): OtelApi | undefined => {
  try {
    return createRequire(import.meta.url)('@opentelemetry/api') as OtelApi
  } catch {
    return undefined
  }
}

const attributesOf = (args: {
  name: ESpan
  fields: SpanFields | undefined
}): Record<string, AttributeValue> => {
  const { fields } = args
  const operation = OPERATION_NAMES[args.name]
  const attributes: Record<string, AttributeValue> = {
    ...(operation === undefined ? {} : { 'gen_ai.operation.name': operation }),
  }
  if (fields === undefined) return attributes

  if (fields.provider !== undefined) attributes['gen_ai.provider.name'] = fields.provider
  if (fields.model !== undefined) attributes['gen_ai.request.model'] = fields.model
  if (fields.threadId !== undefined) attributes['gen_ai.conversation.id'] = fields.threadId
  if (fields.inputTokens !== undefined) {
    attributes['gen_ai.usage.input_tokens'] = fields.inputTokens
  }
  if (fields.outputTokens !== undefined) {
    attributes['gen_ai.usage.output_tokens'] = fields.outputTokens
  }
  if (fields.cacheReadTokens !== undefined) {
    attributes['gen_ai.usage.cache_read.input_tokens'] = fields.cacheReadTokens
  }
  if (fields.cacheWriteTokens !== undefined) {
    attributes['gen_ai.usage.cache_creation.input_tokens'] = fields.cacheWriteTokens
  }
  if (fields.finishReason !== undefined) {
    attributes['gen_ai.response.finish_reasons'] = [fields.finishReason]
  }
  if (fields.tool !== undefined) attributes['gen_ai.tool.name'] = fields.tool
  if (fields.callId !== undefined) attributes['gen_ai.tool.call.id'] = fields.callId
  if (fields.runId !== undefined) attributes['atlas.run.id'] = fields.runId
  if (fields.status !== undefined) attributes['atlas.status'] = fields.status
  if (fields.outcome !== undefined) attributes['atlas.outcome'] = fields.outcome
  if (fields.entry !== undefined) attributes['atlas.entry'] = fields.entry
  if (fields.purpose !== undefined) attributes['atlas.purpose'] = fields.purpose
  if (fields.step !== undefined) attributes['atlas.step'] = fields.step
  if (fields.attempt !== undefined) attributes['atlas.attempt'] = fields.attempt
  return attributes
}

const markAttributeOf = (mark: ESpanMark): string => `atlas.${mark}_ms`

/** Rewrites one free-text value before a span attribute or event leaves the process. */
export type SpanScrubber = (text: string) => string

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const scrubbedOf = (
  attributes: Record<string, AttributeValue>,
  scrub: SpanScrubber | undefined,
): Record<string, AttributeValue> => {
  if (scrub === undefined) return attributes
  const out: Record<string, AttributeValue> = {}
  for (const [key, value] of Object.entries(attributes)) {
    out[key] = typeof value === 'string' ? scrub(value) : value
  }
  return out
}

const exceptionOf = (args: { error: unknown; scrub: SpanScrubber | undefined }): Exception => {
  const { error, scrub } = args
  if (scrub === undefined) return error instanceof Error ? error : messageOf(error)
  const stack = error instanceof Error ? error.stack : undefined
  return {
    name: error instanceof Error ? error.name : 'Error',
    message: scrub(messageOf(error)),
    ...(stack === undefined ? {} : { stack: scrub(stack) }),
  }
}

export class OtelTracer extends TracePort {
  private readonly api: OtelApi
  private readonly agentName: string
  private readonly scrub: SpanScrubber | undefined

  constructor(args: {
    api: OtelApi
    agentName?: string | undefined
    scrub?: SpanScrubber | undefined
  }) {
    super()
    this.api = args.api
    this.agentName = args.agentName ?? TRACER_NAME
    this.scrub = args.scrub
  }

  private attributesFor(args: {
    name: ESpan
    fields: SpanFields | undefined
    extra?: Record<string, AttributeValue> | undefined
  }): Record<string, AttributeValue> {
    return scrubbedOf(
      { ...attributesOf({ name: args.name, fields: args.fields }), ...(args.extra ?? {}) },
      this.scrub,
    )
  }

  span<T>(request: SpanRequest<T>): Promise<T> {
    const name = SPAN_NAMES[request.name]
    if (name === undefined) return request.run(NULL_SPAN_HANDLE)

    const { api } = this
    const parent = request.root === true ? api.ROOT_CONTEXT : api.context.active()
    const span = api.trace.getTracer(TRACER_NAME).startSpan(
      name,
      {
        attributes: this.attributesFor({
          name: request.name,
          fields: request.fields,
          extra: {
            ...(request.name === ESpan.Turn ? { 'gen_ai.agent.name': this.agentName } : {}),
            ...(request.name === ESpan.Turn && request.fields?.threadId !== undefined
              ? { 'gen_ai.agent.id': request.fields.threadId }
              : {}),
          },
        }),
      },
      parent,
    )
    const startedAt = performance.now()
    const marked = new Set<ESpanMark>()
    const handle: SpanHandle = {
      set: (fields) => span.setAttributes(this.attributesFor({ name: request.name, fields })),
      mark: (mark) => {
        if (marked.has(mark)) return
        marked.add(mark)
        span.setAttribute(markAttributeOf(mark), Math.round(performance.now() - startedAt))
      },
    }

    const context = api.trace.setSpan(parent, span)
    return api.context.with(context, async () => {
      try {
        return await request.run(handle)
      } catch (error) {
        span.recordException(exceptionOf({ error, scrub: this.scrub }))
        span.setStatus({
          code: api.SpanStatusCode.ERROR,
          message: this.scrub?.(messageOf(error)) ?? messageOf(error),
        })
        throw error
      } finally {
        span.end()
      }
    })
  }
}

export const otelTracer = (
  args: {
    agentName?: string | undefined
    api?: OtelApi | undefined
    scrub?: SpanScrubber | undefined
  } = {},
): TracePort | undefined => {
  const api = args.api ?? loadOtelApi()
  return api === undefined
    ? undefined
    : new OtelTracer({
        api,
        ...(args.agentName === undefined ? {} : { agentName: args.agentName }),
        ...(args.scrub === undefined ? {} : { scrub: args.scrub }),
      })
}
