import {
  EResourceWait,
  ESpan,
  spanWith,
  type EResourceRefresh,
  type TracePort,
} from '@dltech/atlas-observability'

export type ResourceWait = <T>(args: {
  waitFor: EResourceWait
  resource?: string | undefined
  work: () => Promise<T>
}) => Promise<T>

export const waitingOn = <T>(args: {
  wait: ResourceWait | undefined
  waitFor: EResourceWait
  resource?: string | undefined
  work: () => Promise<T>
}): Promise<T> =>
  args.wait === undefined
    ? args.work()
    : args.wait({ waitFor: args.waitFor, resource: args.resource, work: args.work })

export const refreshSpanOf = (args: {
  trace: TracePort | undefined
  reason: EResourceRefresh | undefined
  work: () => Promise<void>
}): Promise<void> =>
  args.reason === undefined
    ? args.work()
    : spanWith(args.trace, {
        name: ESpan.ResourceRefresh,
        root: true,
        fields: { reason: args.reason },
        run: args.work,
      })

export const spanWaitOf =
  (trace: TracePort | undefined): ResourceWait =>
  (args) =>
    spanWith(trace, {
      name: ESpan.ResourceWait,
      fields: {
        waitFor: args.waitFor,
        ...(args.resource === undefined ? {} : { resource: args.resource }),
      },
      run: args.work,
    })
