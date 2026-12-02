import type { SessionBrowserApi } from '@dltech/atlas-client/browser'

import { api, cloudCall } from '@/lib/api-client'

export type { SessionBrowserApi }

export const sessionBrowserApi: SessionBrowserApi = {
  get: async (sessionId) => {
    const { browser } = await cloudCall(api.sessionBrowser.get.query({ sessionId }))
    return browser
  },
  put: (args) => cloudCall(api.sessionBrowser.put.mutate(args)),
}
