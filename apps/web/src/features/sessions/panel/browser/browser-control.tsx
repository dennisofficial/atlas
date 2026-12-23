'use client'

import { useEffect, useRef, useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'

import {
  EBrowserActivityKind,
  browserActivitySupported,
  browserControlSupported,
  queryBrowserControl,
  setBrowserControl,
  watchBrowserActivity,
} from '@/features/desktop/browser-activity'

const automatingKinds: ReadonlySet<EBrowserActivityKind> = new Set([
  EBrowserActivityKind.Start,
  EBrowserActivityKind.Move,
  EBrowserActivityKind.Click,
])

const supported = () => browserActivitySupported(window) && browserControlSupported(window)

export function BrowserControl(props: { paneId: string | undefined }) {
  const { paneId } = props
  const [available, setAvailable] = useState(false)
  const [human, setHuman] = useState(false)
  const [automating, setAutomating] = useState(false)
  const [pending, setPending] = useState(false)
  const current = useRef<string | undefined>(undefined)
  const revision = useRef(0)

  useEffect(() => {
    current.current = paneId
    revision.current = 0
    setAvailable(false)
    setHuman(false)
    setAutomating(false)
    setPending(false)
    if (paneId === undefined || !supported()) return
    let live = true
    void queryBrowserControl({ host: window, id: paneId }).then((state) => {
      if (!live || current.current !== paneId) return
      if (state === null) return
      setAvailable(true)
      if (revision.current === 0) setHuman(state)
    })
    return () => {
      live = false
    }
  }, [paneId])

  useEffect(() => {
    if (paneId === undefined || !supported()) return
    return watchBrowserActivity({
      host: window,
      onActivity: (activity) => {
        if (activity.kind === EBrowserActivityKind.Control) {
          revision.current += 1
          setAvailable(true)
          setHuman(activity.human)
          if (!activity.human) setAutomating(false)
          return
        }
        if (activity.id !== paneId || !automatingKinds.has(activity.kind)) return
        setAvailable(true)
        setAutomating(true)
      },
    })
  }, [paneId])

  const change = async (next: boolean) => {
    if (paneId === undefined || pending) return
    const asked = paneId
    const seen = ++revision.current
    setPending(true)
    setHuman(next)
    const state = await setBrowserControl({ host: window, id: asked, human: next })
    if (current.current !== asked) return
    setPending(false)
    if (revision.current !== seen) return
    if (state === null) {
      setAvailable(false)
      setHuman(!next)
      return
    }
    setHuman(state)
    if (!state) setAutomating(false)
  }

  if (!available || (!automating && !human)) return null
  if (human)
    return (
      <Button variant="outline" size="sm" disabled={pending} onClick={() => void change(false)}>
        Return control
      </Button>
    )
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => void change(true)}>
      Take over
    </Button>
  )
}
