import { SANDBOX_TAB_PREFIX } from '@dltech/atlas-protocol'
import {
  EBrowserAction,
  EBrowserPlace,
  isPrivateAddress,
  type BrowserInput,
} from '@dltech/atlas-protocol/mac-link'

export enum EBrowserRoute {
  Mac = 'mac',
  Sandbox = 'sandbox',
  MacThenSandbox = 'mac-then-sandbox',
  Both = 'both',
}

export const isSandboxTabId = (tabId: string): boolean => tabId.startsWith(SANDBOX_TAB_PREFIX)

const openRouteOf = (input: BrowserInput): EBrowserRoute => {
  if (input.place === EBrowserPlace.Mac) return EBrowserRoute.Mac
  if (input.place === EBrowserPlace.Sandbox) return EBrowserRoute.Sandbox
  return input.url !== undefined && isPrivateAddress(input.url)
    ? EBrowserRoute.Sandbox
    : EBrowserRoute.MacThenSandbox
}

export const browserRouteOf = (input: BrowserInput): EBrowserRoute => {
  if (input.action === EBrowserAction.Tabs) return EBrowserRoute.Both
  if (input.action === EBrowserAction.Open) return openRouteOf(input)
  return input.tabId !== undefined && isSandboxTabId(input.tabId)
    ? EBrowserRoute.Sandbox
    : EBrowserRoute.Mac
}
