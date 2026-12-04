import { TracePort, type SpanFields, type SpanRequest } from './trace.port'

export class ScopedTracer extends TracePort {
  private readonly inner: TracePort
  private readonly fields: SpanFields

  constructor(args: { inner: TracePort; fields: SpanFields }) {
    super()
    this.inner = args.inner
    this.fields = args.fields
  }

  span<T>(request: SpanRequest<T>): Promise<T> {
    return this.inner.span({ ...request, fields: { ...this.fields, ...request.fields } })
  }
}
