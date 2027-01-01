import { SANDBOX_TAB_PREFIX } from '@dltech/atlas-protocol'
import { EBrowserAction, EBrowserPlace, type BrowserInput } from '@dltech/atlas-protocol/mac-link'

export enum EBrowserRoute {
  Mac = 'mac',
  Sandbox = 'sandbox',
  MacThenSandbox = 'mac-then-sandbox',
  Both = 'both',
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/
const IPV4_IN_IPV6 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/
const PRIVATE_IPV6 = /^(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/

const isPrivateIpv4 = ([first, second]: readonly [number, number]): boolean =>
  first === 0 ||
  first === 10 ||
  first === 127 ||
  (first === 169 && second === 254) ||
  (first === 172 && second >= 16 && second <= 31) ||
  (first === 192 && second === 168)

const isPrivateIpv6 = (address: string): boolean => {
  if (address === '::1' || address === '::') return true
  const mapped = IPV4_IN_IPV6.exec(address)
  if (mapped?.[1] === undefined) return PRIVATE_IPV6.test(address)
  const high = Number.parseInt(mapped[1], 16)
  return isPrivateIpv4([high >> 8, high & 0xff])
}

export const isPrivateAddress = (url: string): boolean => {
  const host = URL.parse(url)?.hostname.replace(/\.$/, '')
  if (host === undefined) return false
  if (host.startsWith('[')) return isPrivateIpv6(host.slice(1, -1))
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  const octets = IPV4.exec(host)
  return octets !== null && isPrivateIpv4([Number(octets[1]), Number(octets[2])])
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
