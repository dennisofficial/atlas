import type { TextareaRenderable } from '@opentui/core'
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react'

import { validDataKey } from '@dltech/atlas-client/artifacts'

export type ArtifactNamePrompt = {
  open: boolean
  error: string | null
  ref: RefObject<TextareaRenderable | null>
  handleOpen: () => void
  handleClose: () => void
  handleSubmit: () => string | null
}

export function useArtifactNamePrompt(): ArtifactNamePrompt {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<TextareaRenderable | null>(null)

  const handleOpen = useCallback(() => {
    setError(null)
    setOpen(true)
  }, [])

  const handleClose = useCallback(() => {
    setError(null)
    setOpen(false)
  }, [])

  const handleSubmit = useCallback((): string | null => {
    const typed = ref.current === null ? '' : ref.current.plainText
    const refusal = validDataKey(typed)
    if (refusal !== null) {
      setError(refusal)
      return null
    }
    setError(null)
    setOpen(false)
    return typed
  }, [])

  return useMemo(
    () => ({ open, error, ref, handleOpen, handleClose, handleSubmit }),
    [error, handleClose, handleOpen, handleSubmit, open],
  )
}
