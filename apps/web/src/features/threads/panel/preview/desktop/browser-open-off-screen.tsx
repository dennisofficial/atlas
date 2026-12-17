'use client'

import { useParams } from 'next/navigation'

import { useBrowserOpenAnswers } from './use-browser-open-answers'

export function BrowserOpenOffScreen() {
  const params: unknown = useParams()
  const sessionId =
    typeof params === 'object' && params !== null ? Reflect.get(params, 'sessionId') : undefined
  useBrowserOpenAnswers({ sessionId: typeof sessionId === 'string' ? sessionId : undefined })
  return null
}
