import { ECallState } from '@dltech/atlas-tool-view'
import type { BrowserGroup } from '../browser-groups'
import { aCall } from '../tools/__tests__/fixture'

export const tab = 'tab-1'

export const activity = (args: { tabId?: string; host?: string }) =>
  JSON.stringify({ tabId: args.tabId ?? tab, host: args.host ?? 'dashboard.stripe.com' })

export const browser = (args: {
  action: string
  tabId?: string
  output?: unknown
  state?: ECallState
  liveOutput?: string
  text?: string
  url?: string
  place?: string
}) => {
  const call = aCall({
    name: 'browser',
    input: {
      action: args.action,
      ...(args.tabId === undefined ? {} : { tabId: args.tabId }),
      ...(args.text === undefined ? {} : { text: args.text }),
      ...(args.url === undefined ? {} : { url: args.url }),
      ...(args.place === undefined ? {} : { place: args.place }),
    },
    output: args.output,
    ...(args.state === undefined ? {} : { state: args.state }),
  })
  return args.liveOutput === undefined ? call : { ...call, liveOutput: args.liveOutput }
}

export const settled = (args: { action: string; tabId?: string; host?: string }) =>
  browser({
    action: args.action,
    ...(args.tabId === undefined ? {} : { tabId: args.tabId }),
    output: { ok: true, message: 'done', tabId: args.tabId ?? tab, host: args.host ?? 'x.test' },
  })

export const only = (groups: readonly BrowserGroup[]): BrowserGroup => {
  const [group] = groups
  if (group === undefined) throw new Error('expected a browser group')
  return group
}
