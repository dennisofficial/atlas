import { z } from 'zod'

import { desktopBridgeOf, watchDesktopBridge } from '@/features/desktop/desktop-bridge'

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

type BridgeInvoke = (payload: unknown) => Promise<unknown> | undefined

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
  event: string
  parse: (raw: unknown) => T | null
  onReport: (report: T) => void
}): () => void {
  return watchDesktopBridge({
    bridge: desktopBridgeOf(args.host),
    event: args.event,
    onReport: (raw) => {
      const report = args.parse(raw)
      if (report !== null) args.onReport(report)
    },
  })
}

export const watchPaneNavigations = (args: {
  host: object
  onReport: (report: PaneNavigation) => void
}): (() => void) =>
  watch({
    ...args,
    event: 'onPaneNavigated',
    parse: parsedInto(paneNavigationSchema),
  })

export const watchPaneTitles = (args: {
  host: object
  onReport: (report: PaneTitle) => void
}): (() => void) => watch({ ...args, event: 'onPaneTitled', parse: parsedInto(paneTitleSchema) })

export const watchPaneEvents = (args: {
  host: object
  onEvent: (event: PaneEvent) => void
}): (() => void) =>
  watch({
    ...args,
    event: 'onPaneEvent',
    parse: parsePaneEvent,
    onReport: args.onEvent,
  })

export const paneEventsSupported = (host: object): boolean =>
  invokeOf(desktopBridgeOf(host), 'onPaneEvent') !== null

export const watchBrowserOpens = (args: {
  host: object
  onOpen: (request: BrowserOpen) => void
}): (() => void) =>
  watch({
    ...args,
    event: 'onBrowserOpen',
    parse: parsedInto(browserOpenSchema),
    onReport: args.onOpen,
  })

export const answerBrowserOpen = (args: {
  host: object
  answer: { requestId: string; tabId?: string; problem?: string }
}): Promise<unknown> | undefined => {
  const bridge = desktopBridgeOf(args.host)
  const invoke = invokeOf(bridge, 'browserOpened')
  if (bridge === null || invoke === null) return undefined
  try {
    return Promise.resolve(invoke.call(bridge, args.answer)).catch(() => undefined)
  } catch {
    return undefined
  }
}
