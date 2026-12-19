import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import type { FileSystemPort, ProcessHandle, ProcessPort } from '@dltech/atlas-core'
import { SandboxGoneError } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxRuntime,
  SandboxState,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import type {
  CreateSandboxSessionOptions,
  SandboxSession,
  SandboxSessionEndReason,
  SandboxSessionState,
  SandboxStateStore,
} from './types'

export const memorySandboxStateStore = (): SandboxStateStore => {
  let current: SandboxSessionState | undefined
  return {
    load: async () => current,
    save: async (state) => {
      current = state
    },
    clear: async () => {
      current = undefined
    },
  }
}

const isGone = (error: unknown): boolean => error instanceof SandboxGoneError

const unref = (timer: ReturnType<typeof setTimeout>): void => {
  const handle = timer as unknown as { unref?: () => void }
  handle.unref?.()
}

type Activity = {
  begin(): void
  end(): void
}

const callableOf = (value: unknown): ((...rest: unknown[]) => unknown) =>
  value as (...rest: unknown[]) => unknown

const trackCall = (args: {
  readonly target: object
  readonly value: (...rest: readonly unknown[]) => unknown
  readonly activity: Activity
}): ((...rest: readonly unknown[]) => unknown) => {
  return (...rest) => {
    args.activity.begin()
    try {
      const result = Reflect.apply(args.value, args.target, rest)
      if (!(result instanceof Promise)) {
        args.activity.end()
        return result
      }
      return result.finally(args.activity.end)
    } catch (error) {
      args.activity.end()
      throw error
    }
  }
}

const trackFiles = (port: FileSystemPort, activity: Activity): FileSystemPort =>
  new Proxy(port, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver)
      if (typeof value !== 'function') return value
      return trackCall({ target, value: callableOf(value), activity })
    },
  })

const trackProcesses = (port: ProcessPort, activity: Activity): ProcessPort =>
  new Proxy(port, {
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver)
      if (typeof value !== 'function') return value
      if (key !== 'spawn') return trackCall({ target, value: callableOf(value), activity })
      return (args: Parameters<ProcessPort['spawn']>[0]): ProcessHandle => {
        activity.begin()
        try {
          const handle = port.spawn(args)
          void handle.exited.finally(activity.end).catch(() => undefined)
          return handle
        } catch (error) {
          activity.end()
          throw error
        }
      }
    },
  })

/** Open one sandbox session: start on first use and resume from the state the thread log kept. */
export const createSandboxSession = (options: CreateSandboxSessionOptions): SandboxSession => {
  const { provider } = options
  const protocol = provider.stateProtocolVersion ?? 1
  const store = options.stateStore ?? memorySandboxStateStore()
  const idleMs = options.idleTimeoutMs ?? 5 * 60_000
  const sessionId = options.sessionId ?? options.threadId ?? 'main'
  const workspaceRoot = resolve(options.workspaceDirectory ?? process.cwd())
  const storagePath = resolve(
    options.storagePath ?? join(tmpdir(), 'atlas-sandbox', encodeURIComponent(sessionId)),
  )
  const openArgs = { sessionId, workspaceRoot, storagePath }
  let state: SandboxState | undefined
  let runtime: SandboxRuntime | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = 0
  let closed = false
  let lifecycle: Promise<unknown> = Promise.resolve()

  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = lifecycle.then(work, work)
    lifecycle = next.catch(() => undefined)
    return next
  }

  const cancelIdle = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  const scheduleIdle = (): void => {
    if (idleMs === false || closed || active > 0 || runtime === undefined) return
    cancelIdle()
    timer = setTimeout(() => {
      timer = undefined
      void idleNow()
    }, idleMs)
    unref(timer)
  }

  const release = async (reason: SandboxSessionEndReason): Promise<void> => {
    const saved = state
    const args = { sessionId, ...(saved === undefined ? {} : { state: saved }) }
    if (reason === 'deleted') {
      if (provider.delete === undefined) await provider.stop(args)
      else await provider.delete(args)
      await store.clear?.()
      return
    }
    await provider.stop(args)
  }

  const idleNow = (): Promise<void> =>
    exclusive(async () => {
      if (runtime === undefined) return
      const saved = state
      runtime = undefined
      const args = { sessionId, ...(saved === undefined ? {} : { state: saved }) }
      void (provider.idle === undefined ? provider.stop(args) : provider.idle(args)).catch(
        () => undefined,
      )
    })

  const activity: Activity = {
    begin: () => {
      active += 1
      cancelIdle()
    },
    end: () => {
      active = Math.max(0, active - 1)
      if (active === 0) scheduleIdle()
    },
  }

  const openOnce = async (): Promise<SandboxRuntime> => {
    if (runtime !== undefined) return runtime
    const persisted = await store.load()
    if (
      persisted !== undefined &&
      persisted.provider === provider.name &&
      persisted.protocol === protocol
    ) {
      try {
        const resumed = await provider.resume({ ...openArgs, state: persisted.state })
        state = persisted.state
        runtime = resumed
        scheduleIdle()
        return resumed
      } catch (error) {
        if (!isGone(error)) throw error
      }
    }
    const started = await provider.start(openArgs)
    state = started.state
    runtime = started.runtime
    await store.save({ provider: provider.name, protocol, state: started.state })
    scheduleIdle()
    return started.runtime
  }

  const open = (): Promise<SandboxRuntime> => {
    if (closed) return Promise.reject(new Error('The sandbox session is closed'))
    return exclusive(openOnce)
  }

  const finish = (reason: SandboxSessionEndReason): Promise<void> =>
    exclusive(async () => {
      cancelIdle()
      runtime = undefined
      await release(reason)
    })

  return {
    providerName: provider.name,
    runtime: open,
    files: async () => trackFiles((await open()).files, activity),
    processes: async () => trackProcesses((await open()).processes, activity),
    root: async () => (await open()).workspaceRoot,
    touch: () => {
      if (active > 0) return
      scheduleIdle()
    },
    end: (reason?: SandboxSessionEndReason) => finish(reason ?? 'completed'),
    close: () => {
      closed = true
      return finish('completed')
    },
  }
}
