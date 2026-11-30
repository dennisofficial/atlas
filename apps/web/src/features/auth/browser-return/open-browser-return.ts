import { EReturnSurface, startLinkFor, stateOfStartLink } from '@dltech/atlas-core'

import { isDesktopHost } from '@/features/desktop/desktop-attributes'

import { returnThroughDesktopHost } from './desktop-browser-return'
import { returnWindowNameOf } from './return-action'

export const RETURN_WINDOW_FEATURES = 'noopener,noreferrer'

export const openReturnTargetOf = (args: {
  url: string
  desktop: boolean
}): {
  href: string
  windowName: string
  features: string
} => ({
  href: startLinkFor({
    url: args.url,
    surface: args.desktop ? EReturnSurface.Desktop : EReturnSurface.Web,
  }),
  windowName: returnWindowNameOf(stateOfStartLink(args.url)),
  features: RETURN_WINDOW_FEATURES,
})

const openInWindow = (args: { url: string; desktop: boolean }): void => {
  const target = openReturnTargetOf(args)
  window.open(target.href, target.windowName, target.features)
}

export const openBrowserReturnAsync = async (args: {
  url: string
  host?: object
  pollMs?: number
}): Promise<void> => {
  const host = args.host ?? window
  if (!isDesktopHost(host)) return openInWindow({ url: args.url, desktop: false })
  const handled = await returnThroughDesktopHost({
    url: args.url,
    host,
    ...(args.pollMs === undefined ? {} : { pollMs: args.pollMs }),
  })
  if (!handled) openInWindow({ url: args.url, desktop: true })
}

export const openBrowserReturn = (args: { url: string; host?: object }): void => {
  void openBrowserReturnAsync(args)
}
