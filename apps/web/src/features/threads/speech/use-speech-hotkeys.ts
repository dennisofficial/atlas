'use client'

import { useEffect } from 'react'

import type { SpeechPlayerScope } from './use-speech-player'
import { isTextField } from './use-speech-highlight'

export function useSpeechHotkeys(scope: SpeechPlayerScope | null): void {
  const open = scope !== null && scope.state.messageId !== null
  useEffect(() => {
    if (!open || scope === null) return undefined
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTextField(event.target)) return
      if (event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault()
        scope.toggle()
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        scope.back()
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        scope.forward()
        return
      }
      if (event.key === '[') {
        scope.stepRate(-1)
        return
      }
      if (event.key === ']') {
        scope.stepRate(1)
        return
      }
      if (event.key === 'Escape') scope.close()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, scope])
}
