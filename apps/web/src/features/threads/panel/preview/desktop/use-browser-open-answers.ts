import { useEffect } from 'react'

import { answerBrowserOpen, watchBrowserOpens } from './pane-bridge'
import { answersOffScreen, openIsStale, OFF_SCREEN_PROBLEM } from './browser-open'

export function useBrowserOpenAnswers({ sessionId }: { sessionId: string | undefined }): void {
  useEffect(
    () =>
      watchBrowserOpens({
        host: window,
        onOpen: (request) => {
          if (openIsStale({ request, now: Date.now() })) return
          if (!answersOffScreen({ request, sessionId })) return
          void answerBrowserOpen({
            host: window,
            answer: { requestId: request.requestId, problem: OFF_SCREEN_PROBLEM },
          })
        },
      }),
    [sessionId],
  )
}
