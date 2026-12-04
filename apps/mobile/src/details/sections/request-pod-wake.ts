import type { ApiClient } from '@dltech/atlas-api-router'

import { SIGN_IN_REQUIRED } from './pod-failure'

export const requestPodWake = async (args: {
  api: ApiClient | undefined
  sessionId: string
}): Promise<void> => {
  if (args.api === undefined) throw new Error(SIGN_IN_REQUIRED)
  await args.api.sessions.wakePod.mutate({ sessionId: args.sessionId })
}
