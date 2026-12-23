import { useEffect, useRef, useState, type RefObject } from 'react'

import type { PaneCommand } from '@/features/threads/panel/preview/desktop/pane-command'
import type { PaneStateRecord } from '@/features/threads/panel/preview/desktop/pane-state'

type FocusIntent = { id: string | undefined; nonce: number; seen: PaneStateRecord | undefined }

const OPERATOR_INPUT = ['pointerdown', 'keydown'] as const

export function useTabFocus(args: {
  rootRef: RefObject<HTMLElement | null>
  enabled: boolean
  activeId: string | undefined
  stateOf: (id: string) => PaneStateRecord | undefined
  run: (command: PaneCommand) => Promise<boolean>
}): (id: string | undefined) => void {
  const { rootRef, enabled, activeId, stateOf, run } = args
  const [intent, setIntent] = useState<FocusIntent | undefined>(undefined)
  const nonce = useRef(0)
  const settled = useRef(0)

  useEffect(() => {
    if (intent === undefined || intent.nonce === settled.current) return
    const handleInput = (event: Event) => {
      const { target } = event
      if (target instanceof Node && rootRef.current?.contains(target) === true) return
      settled.current = intent.nonce
    }
    for (const name of OPERATOR_INPUT) document.addEventListener(name, handleInput, true)
    return () => {
      for (const name of OPERATOR_INPUT) document.removeEventListener(name, handleInput, true)
    }
  }, [intent, rootRef])

  useEffect(() => {
    if (intent === undefined || intent.nonce === settled.current || !enabled) return
    const id = intent.id ?? activeId
    if (id === undefined || id !== activeId) return
    const record = stateOf(id)
    if (record === undefined || record === intent.seen) return
    settled.current = intent.nonce
    void run({ kind: 'focus' })
  }, [activeId, enabled, intent, run, stateOf])

  return (id) => {
    nonce.current += 1
    setIntent({ id, nonce: nonce.current, seen: id === undefined ? undefined : stateOf(id) })
  }
}
