import { useEffect, useSyncExternalStore } from 'react'

import { shellTailsStore } from './background-tails-store'

export const usePublishShellTails = (args: {
  sessionId: string
  tails: Readonly<Record<string, string>>
}): void => {
  const { sessionId, tails } = args
  useEffect(() => {
    shellTailsStore.publish({ sessionId, tails })
  }, [sessionId, tails])
  useEffect(() => () => shellTailsStore.clear(sessionId), [sessionId])
}

export const useShellTail = (args: { sessionId: string; shellId: string }): string | undefined => {
  const { sessionId, shellId } = args
  return useSyncExternalStore(shellTailsStore.subscribe, () =>
    shellTailsStore.tailOf({ sessionId, shellId }),
  )
}
