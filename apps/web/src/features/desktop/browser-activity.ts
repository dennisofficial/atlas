import { z } from 'zod'

import { desktopBridgeOf, watchDesktopBridge } from './desktop-bridge'

export enum EBrowserActivityKind {
  Start = 'start',
  Move = 'move',
  Click = 'click',
  Hide = 'hide',
  End = 'end',
  Control = 'control',
}

const activitySchema = z.object({
  id: z.string().min(1),
  kind: z.enum(EBrowserActivityKind),
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  human: z.boolean(),
  callId: z.string().min(1).optional(),
})

const controlSchema = z.object({ human: z.boolean() })

export type BrowserActivity = z.infer<typeof activitySchema>

export type BrowserControlChange = { id: string; human?: boolean | undefined }

type Bridge = {
  onBrowserActivity?: (listener: (raw: unknown) => void) => void
  browserControl?: (request: BrowserControlChange) => Promise<unknown>
}

const bridgeOf = (host: object): Bridge | null => desktopBridgeOf(host)

const callOf = <T>(bridge: Bridge | null, name: keyof Bridge): T | null => {
  if (bridge === null) return null
  const value = bridge[name]
  return typeof value === 'function' ? (value as T) : null
}

export function parseBrowserActivity(raw: unknown): BrowserActivity | null {
  const result = activitySchema.safeParse(raw)
  return result.success ? result.data : null
}

export const browserActivitySupported = (host: object): boolean =>
  callOf(bridgeOf(host), 'onBrowserActivity') !== null

export const browserControlSupported = (host: object): boolean =>
  callOf(bridgeOf(host), 'browserControl') !== null

export function watchBrowserActivity(args: {
  host: object
  onActivity: (activity: BrowserActivity) => void
}): () => void {
  return watchDesktopBridge({
    bridge: desktopBridgeOf(args.host),
    event: 'onBrowserActivity',
    onReport: (raw) => {
      const activity = parseBrowserActivity(raw)
      if (activity !== null) args.onActivity(activity)
    },
  })
}

const controlOf = (raw: unknown): boolean | null => {
  const result = controlSchema.safeParse(raw)
  return result.success ? result.data.human : null
}

async function control(args: {
  host: object
  change: BrowserControlChange
}): Promise<boolean | null> {
  const bridge = bridgeOf(args.host)
  const call = callOf<NonNullable<Bridge['browserControl']>>(bridge, 'browserControl')
  if (bridge === null || call === null) return null
  try {
    return controlOf(await call.call(bridge, args.change))
  } catch {
    return null
  }
}

export const queryBrowserControl = (args: { host: object; id: string }): Promise<boolean | null> =>
  control({ host: args.host, change: { id: args.id } })

export const setBrowserControl = (args: {
  host: object
  id: string
  human: boolean
}): Promise<boolean | null> =>
  control({ host: args.host, change: { id: args.id, human: args.human } })
