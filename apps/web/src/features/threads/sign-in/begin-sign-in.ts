import { beginCardSignIn, cardSurfaceOf } from '@dltech/atlas-client/browser-return'
import { EReturnSurface } from '@dltech/atlas-core'

import { openBrowserReturn } from '@/features/auth/browser-return'
import { isDesktopHost } from '@/features/desktop/desktop-attributes'
import { api } from '@/lib/api-client'

import type { SignInItem } from '../data/transcript-items'

export const beginSignIn = (item: SignInItem): Promise<void> => {
  const surface = isDesktopHost(window) ? EReturnSurface.Desktop : EReturnSurface.Web
  return beginCardSignIn({
    key: item.id,
    begin: () =>
      api.mcpOauth.beginForSession.mutate({
        sessionId: item.sessionId,
        server: item.subject,
        surface: cardSurfaceOf(surface),
      }),
    open: (url) => openBrowserReturn({ url }),
  })
}
