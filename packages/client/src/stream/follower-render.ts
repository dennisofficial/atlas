import { derivedViewOf } from './derived-session-view'
import { snapshotOf, type FollowedState, type SessionSnapshot } from './follower-state'
import type { StreamScheduler } from './stream-ports'

export const CATCH_UP_HOLD_MS = 5_000

export const COALESCE_FLUSH_MS = 50

export type FollowerRender = {
  getSnapshot(): SessionSnapshot
  subscribe(listener: () => void): () => void
  schedule(): void
  flush(): void
  defer(): void
}

export const createFollowerRender = (args: {
  scheduler: StreamScheduler
  innerOf: () => FollowedState
}): FollowerRender => {
  const { scheduler, innerOf } = args
  const listeners = new Set<() => void>()
  const composed = (): SessionSnapshot => {
    const inner = innerOf()
    return snapshotOf({
      inner,
      derived: derivedViewOf({ window: inner.window, frame: inner.frame, now: scheduler.now() }),
    })
  }
  let snapshot = composed()
  let stale = false
  let holding = false
  let timer: unknown
  let deadline: number | undefined

  const compose = (): void => {
    if (!stale) return
    stale = false
    snapshot = composed()
  }

  const notify = (): void => {
    for (const listener of [...listeners]) listener()
  }

  const clear = (): void => {
    if (timer !== undefined) scheduler.clearTimeout(timer)
    timer = undefined
    deadline = undefined
    holding = false
  }

  const fire = (): void => {
    timer = undefined
    deadline = undefined
    holding = false
    compose()
    notify()
  }

  const arm = (armArgs: { after: number; hold: boolean }): void => {
    const at = scheduler.now() + armArgs.after
    if (deadline !== undefined && deadline <= at) return
    clear()
    holding = armArgs.hold
    deadline = at
    timer = scheduler.setTimeout(fire, armArgs.after)
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    schedule: () => {
      stale = true
      compose()
      if (holding) clear()
      arm({ after: COALESCE_FLUSH_MS, hold: false })
    },
    flush: () => {
      clear()
      stale = true
      compose()
      notify()
    },
    defer: () => {
      stale = true
      if (holding) return
      clear()
      arm({ after: CATCH_UP_HOLD_MS, hold: true })
    },
  }
}
