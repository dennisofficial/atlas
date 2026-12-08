'use client'

import { useState } from 'react'

import { replacePod } from '@dltech/atlas-session-details'

import { sessionsApi } from '@/features/sessions/data/sessions-api'

export const REPLACE_POD_FAILED = 'Could not replace the pod.'

export type ReplacePodConfirmation = {
  open: boolean
  error: string | undefined
  handleRequest: () => void
  handleConfirm: () => void
  handleCancel: () => void
}

export const useReplacePod = (sessionId: string): ReplacePodConfirmation => {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const handleRequest = () => {
    setError(undefined)
    setOpen(true)
  }
  const handleCancel = () => setOpen(false)
  const handleConfirm = () => {
    setOpen(false)
    replacePod({ api: sessionsApi, sessionId }).catch((cause: unknown) => {
      setError(
        cause instanceof Error ? `${REPLACE_POD_FAILED} ${cause.message}` : REPLACE_POD_FAILED,
      )
    })
  }
  return { open, error, handleRequest, handleConfirm, handleCancel }
}
