import { z } from 'zod'

import { parsePaneEvent, type PaneEvent } from './pane-events'

const paneNavigationSchema = z.object({ id: z.string().min(1), url: z.string().min(1) })
const paneTitleSchema = z.object({ id: z.string().min(1), title: z.string() })
const browserOpenSchema = z.object({
  requestId: z.string().min(1),
  sessionId: z.string().min(1),
  url: z.string().min(1),
  sentAt: z.number().optional(),
})

export type PaneNavigation = z.infer<typeof paneNavigationSchema>
export type PaneTitle = z.infer<typeof paneTitleSchema>
export type BrowserOpen = z.infer<typeof browserOpenSchema>

type BridgeListener = (report: unknown) => void
type BridgeCall = (listener: BridgeListener) => void
type BridgeInvoke = (payload: unknown) => Promise<unknown> | undefined

const bridgeOf = (host: object): object | null => {
  const bridge: unknown = Reflect.get(host, 'atlasDesktop')
  return typeof bridge === 'object' && bridge !== null ? bridge : null
}

const callOf = (bridge: object | null, name: string): BridgeCall | null => {
  if (bridge === null) return null
  const value = Reflect.get(bridge, name)
  return typeof value === 'function' ? (value as BridgeCall) : null
}

const invokeOf = (bridge: object | null, name: string): BridgeInvoke | null => {
  if (bridge === null) return null
  const value = Reflect.get(bridge, name)
  return typeof value === 'function' ? (value as BridgeInvoke) : null
}

const parsedInto = <T>(schema: z.ZodType<T>) => {
  const parse = (raw: unknown): T | null => {
    const result = schema.safeParse(raw)
    return result.success ? result.data : null
  }
  return parse
}

function watch<T>(args: {
  host: object
  on: string
  off: string
  parse: (raw: unknown) => T | null
  onReport: (report: T) => void
}): () => void {
  const bridge = bridgeOf(args.host)
  const on = callOf(bridge, args.on)
  const off = callOf(bridge, args.off)
  if (bridge === null || on === null) return () => undefined
  const listener: BridgeListener = (raw) => {
    const report = args.parse(raw)
    if (report !== null) args.onReport(report)
  }
  on.call(bridge, listener)
  return () => {
    off?.call(bridge, listener)
  }
}

export const watchPaneNavigations = (args: {
  host: object
  onReport: (report: PaneNavigation) => void
}): (() => void) =>
  watch({
    ...args,
    on: 'onPaneNavigated',
    off: 'offPaneNavigated',
    parse: parsedInto(paneNavigationSchema),
  })

export const watchPaneTitles = (args: {
  host: object
  onReport: (report: PaneTitle) => void
}): (() => void) =>
  watch({ ...args, on: 'onPaneTitled', off: 'offPaneTitled', parse: parsedInto(paneTitleSchema) })

export const watchPaneEvents = (args: {
  host: object
  onEvent: (event: PaneEvent) => void
}): (() => void) =>
  watch({
    ...args,
    on: 'onPaneEvent',
    off: 'offPaneEvent',
    parse: parsePaneEvent,
    onReport: args.onEvent,
  })

export const paneEventsSupported = (host: object): boolean =>
  callOf(bridgeOf(host), 'onPaneEvent') !== null

export const watchBrowserOpens = (args: {
  host: object
  onOpen: (request: BrowserOpen) => void
}): (() => void) =>
  watch({
    ...args,
    on: 'onBrowserOpen',
    off: 'offBrowserOpen',
    parse: parsedInto(browserOpenSchema),
    onReport: args.onOpen,
  })

export const answerBrowserOpen = (args: {
  host: object
  answer: { requestId: string; tabId?: string; problem?: string }
}): Promise<unknown> | undefined => {
  const bridge = bridgeOf(args.host)
  const invoke = invokeOf(bridge, 'browserOpened')
  if (bridge === null || invoke === null) return undefined
  try {
    return Promise.resolve(invoke.call(bridge, args.answer)).catch(() => undefined)
  } catch {
    return undefined
  }
}
