'use client'

import { useEffect, useRef, useState } from 'react'

import { changeRegistry, hidden, shown } from '../frame-registry'
import { sendPaneCommand } from './pane-client'
import { createPaneSync, type PaneSync } from './pane-sync'
import { paneTargetIdOf } from './pane-target'

export function PaneSlot(props: { threadId: string; tabId: string; url: string }) {
  const { threadId, tabId, url } = props
  const id = paneTargetIdOf({ threadId, tabId })
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const sync = useRef<PaneSync | undefined>(undefined)
  const latest = useRef(url)

  useEffect(() => {
    latest.current = url
  }, [url])

  useEffect(() => {
    if (element === null) return
    changeRegistry((registry) => shown({ registry, slot: { threadId, tabId, element } }))
    return () => changeRegistry((registry) => hidden({ registry, element }))
  }, [element, threadId, tabId])

  useEffect(() => {
    if (element === null) return
    const held = createPaneSync({
      element,
      id,
      url: latest.current,
      send: (command) => sendPaneCommand({ id, command }),
    })
    sync.current = held
    return () => {
      held.stop()
      sync.current = undefined
    }
  }, [element, id])

  useEffect(() => {
    sync.current?.apply(url)
  }, [url])

  return <div ref={setElement} className="size-full" />
}
