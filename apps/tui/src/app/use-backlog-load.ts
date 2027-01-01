import { useEffect, useRef, useState } from 'react'

import { messageOf } from '../message-of'

export type BacklogLoad<T> = { data: T | null; failure: string | null }

type Held<T> = BacklogLoad<T> & { key: string | null }

const IDLE: Held<never> = { key: null, data: null, failure: null }

export function useBacklogLoad<T>(args: {
  key: string | null
  revision: number
  request: () => Promise<T>
}): BacklogLoad<T> {
  const { key, revision } = args
  const [held, setHeld] = useState<Held<T>>(IDLE)
  const request = useRef(args.request)
  request.current = args.request

  useEffect(() => {
    if (key === null) {
      setHeld(IDLE)
      return undefined
    }

    let live = true
    setHeld((current) =>
      current.key === key ? { ...current, failure: null } : { key, data: null, failure: null },
    )
    void request.current().then(
      (data) => {
        if (live) setHeld({ key, data, failure: null })
      },
      (failure: unknown) => {
        if (!live) return
        setHeld((current) => ({ key, data: current.data, failure: messageOf(failure) }))
      },
    )

    return () => {
      live = false
    }
  }, [key, revision])

  return held.key === key ? held : IDLE
}
