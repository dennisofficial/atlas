'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { EDesktopShortcut } from './desktop-shortcut'
import { answerDesktopQuit, watchDesktopControls } from './desktop-controls-bridge'
import { watchDesktopMouseHistory, type DesktopShortcutPress } from './desktop-mouse-history'
import { dispatchShortcut } from './desktop-shortcut-targets'
import { QuitConfirmation } from './quit-confirmation'
import { useIsDesktop } from './use-is-desktop'

type Prompt = { requestId: number; answering: boolean }

export function DesktopControls() {
  const desktop = useIsDesktop()
  const [prompt, setPrompt] = useState<Prompt | undefined>(undefined)
  const shown = useRef<Prompt | undefined>(undefined)
  const answered = useRef<number | undefined>(undefined)

  const show = useCallback((next: Prompt | undefined) => {
    shown.current = next
    setPrompt(next)
  }, [])

  const settle = useCallback(
    async (approved: boolean) => {
      const current = shown.current
      if (current === undefined || current.answering) return
      answered.current = current.requestId
      show({ requestId: current.requestId, answering: true })
      await answerDesktopQuit({ host: window, requestId: current.requestId, approved })
      if (shown.current?.requestId === current.requestId) show(undefined)
    },
    [show],
  )

  const handleShortcut = useCallback(
    ({ shortcut, activeElement }: DesktopShortcutPress) => {
      if (shown.current !== undefined) {
        if (shortcut.action === EDesktopShortcut.CloseTab) void settle(false)
        return
      }
      dispatchShortcut({
        shortcut,
        activeElement,
      })
    },
    [settle],
  )

  useEffect(() => {
    if (!desktop) return
    const unwatchControls = watchDesktopControls({
      host: window,
      onShortcut: (shortcut) => handleShortcut({ shortcut, activeElement: document.activeElement }),
      onQuitRequest: ({ requestId }) => {
        if (requestId === answered.current) return
        if (shown.current?.requestId === requestId) return
        show({ requestId, answering: false })
      },
    })
    const unwatchMouse = watchDesktopMouseHistory({ view: document, onShortcut: handleShortcut })
    return () => {
      unwatchControls()
      unwatchMouse()
    }
  }, [desktop, handleShortcut, show])

  if (!desktop) return null
  return (
    <QuitConfirmation
      open={prompt !== undefined}
      answering={prompt?.answering === true}
      onAnswer={(approved) => {
        void settle(approved)
      }}
    />
  )
}
