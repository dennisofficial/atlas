import { useCallback, useEffect, useRef, useState } from 'react'

import type { SessionApi } from './session-api'

export const REPLACE_POD_PROMPT =
  'Replace this pod? Atlas starts a new pod for this session. The conversation and the context folder come back, and the repository is cloned and set up again. Unpushed changes, installed dependencies and running services stay on the old pod. Atlas keeps the old pod and does not delete it.'

export const REPLACE_POD_KEYS = 'y replace   esc keep'

export type ReplacePodControl = {
  confirming: boolean
  handleOpen: () => void
  handleConfirm: () => void
  handleCancel: () => void
  handleKey: (key: { name?: string | undefined }) => boolean
}

export function useReplacePod(args: {
  api: Pick<SessionApi, 'runCommand'>
  sessionId: string
  onProblem: (reason: string) => void
}): ReplacePodControl {
  const { api, sessionId, onProblem } = args
  const [confirming, setConfirming] = useState(false)
  const inFlight = useRef(false)

  useEffect(() => {
    setConfirming(false)
  }, [sessionId])

  const handleOpen = useCallback(() => setConfirming(true), [])

  const handleCancel = useCallback(() => setConfirming(false), [])

  const handleConfirm = useCallback(() => {
    setConfirming(false)
    if (inFlight.current) return
    inFlight.current = true
    void api.runCommand({ sessionId, name: 'replace-pod', args: { confirmed: true } }).then(
      () => {
        inFlight.current = false
      },
      (error: unknown) => {
        inFlight.current = false
        onProblem(error instanceof Error ? error.message : 'the pod could not be replaced')
      },
    )
  }, [api, onProblem, sessionId])

  const handleKey = useCallback(
    (key: { name?: string | undefined }): boolean => {
      if (!confirming) return false
      if (key.name === 'y') handleConfirm()
      if (key.name === 'escape') handleCancel()
      return true
    },
    [confirming, handleCancel, handleConfirm],
  )

  return { confirming, handleOpen, handleConfirm, handleCancel, handleKey }
}
