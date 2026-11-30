'use client'

import { type AnimationEvent, type KeyboardEvent, useState } from 'react'

import { useIsMobile } from '@dltech/atlas-ui/hooks/use-mobile'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { ContextFileView, EFileDismiss } from '../files/context-file-view'

const prefersReducedMotion = (): boolean =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const ENTER_MOTION =
  'animate-in fade-in-0 zoom-in-[0.98] slide-in-from-right-4 duration-200 ease-out motion-reduce:animate-none'
const EXIT_MOTION =
  'animate-out fade-out-0 zoom-out-[0.98] slide-out-to-right-4 duration-150 ease-in fill-mode-forwards'

function useLeavingPath(path: string | undefined) {
  const [held, setHeld] = useState(path)
  if (path !== undefined && path !== held) setHeld(path)
  if (path === undefined && held !== undefined && prefersReducedMotion()) setHeld(undefined)
  const leaving = path === undefined && held !== undefined
  const handleLeft = (event: AnimationEvent) => {
    if (leaving && event.target === event.currentTarget) setHeld(undefined)
  }
  return { shownPath: path ?? held, leaving, handleLeft }
}

export function SessionContextViewer(props: {
  sessionId: string
  path: string | undefined
  shown: boolean
  onClose: () => void
}) {
  const isMobile = useIsMobile()
  const { shownPath, leaving, handleLeft } = useLeavingPath(props.path)
  if (!props.shown || isMobile || shownPath === undefined) return null

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    props.onClose()
  }

  return (
    <div
      data-session-context-viewer
      data-leaving={leaving ? '' : undefined}
      role="dialog"
      aria-modal={false}
      aria-label={`Context file ${shownPath}`}
      onKeyDown={handleKeyDown}
      onAnimationEnd={handleLeft}
      className={cn(
        'absolute top-17 right-[21.5rem] bottom-3 left-3 z-10 hidden min-h-0 flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-border @min-[64rem]:flex',
        leaving ? cn(EXIT_MOTION, 'pointer-events-none') : ENTER_MOTION,
      )}
    >
      <div
        key={shownPath}
        className="flex min-h-0 flex-1 flex-col animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none"
      >
        <ContextFileView
          sessionId={props.sessionId}
          path={shownPath}
          onBack={props.onClose}
          dismiss={EFileDismiss.Close}
        />
      </div>
    </div>
  )
}
