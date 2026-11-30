'use client'

import type { KeyboardEvent } from 'react'

import { useIsMobile } from '@dltech/atlas-ui/hooks/use-mobile'

import { EFileDismiss, ContextFileView } from '../files/context-file-view'

export function SessionContextViewer(props: {
  sessionId: string
  path: string | undefined
  shown: boolean
  onClose: () => void
}) {
  const isMobile = useIsMobile()
  if (!props.shown || isMobile || props.path === undefined) return null

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    props.onClose()
  }

  return (
    <div
      data-session-context-viewer
      role="dialog"
      aria-modal={false}
      aria-label={`Context file ${props.path}`}
      onKeyDown={handleKeyDown}
      className="absolute top-17 right-[21.5rem] bottom-3 left-3 z-10 hidden min-h-0 flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-border @min-[64rem]:flex"
    >
      <ContextFileView
        sessionId={props.sessionId}
        path={props.path}
        onBack={props.onClose}
        dismiss={EFileDismiss.Close}
      />
    </div>
  )
}
