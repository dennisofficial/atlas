import type { RecordEvent, RecordEventBody } from '../event'

export enum EPluginViewEvents {
  Cached = 'cached',
  Visible = 'visible',
  Surviving = 'surviving',
}

export type PluginViewFold<TState = unknown> = {
  name: string
  initial: TState
  fold(state: TState, event: RecordEvent): TState
  rewindable?: boolean
  probes?: readonly (readonly RecordEventBody[])[]
  events?: EPluginViewEvents
}

export class UnknownPluginViewError extends Error {
  constructor(name: string) {
    super(`no plugin view is registered under the name ${name}`)
    this.name = 'UnknownPluginViewError'
  }
}

export const pluginViewOf = <TState>(args: {
  views: readonly PluginViewFold[]
  bag: Readonly<Record<string, unknown>>
  name: string
}): TState => {
  if (Object.hasOwn(args.bag, args.name)) return args.bag[args.name] as TState
  const view = args.views.find((each) => each.name === args.name)
  if (view === undefined) throw new UnknownPluginViewError(args.name)
  return view.initial as TState
}
