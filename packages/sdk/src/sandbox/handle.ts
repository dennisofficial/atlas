import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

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
  let opening: Promise<SandboxRuntime> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const scheduleIdle = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    if (idleMs === false) return
    timer = setTimeout(() => {
      timer = undefined
      const saved = state
      runtime = undefined
      opening = undefined
      void (
        provider.idle === undefined
          ? provider.stop({ sessionId, ...(saved === undefined ? {} : { state: saved }) })
          : provider.idle({ sessionId, ...(saved === undefined ? {} : { state: saved }) })
      ).catch(() => undefined)
    }, idleMs)
    unref(timer)
  }

  const open = async (): Promise<SandboxRuntime> => {
    if (runtime !== undefined) return runtime
    if (opening !== undefined) return opening
    opening = (async () => {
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
    })()
    try {
      return await opening
    } catch (error) {
      opening = undefined
      throw error
    }
  }

  const end = async (reason: SandboxSessionEndReason = 'completed'): Promise<void> => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    const saved = state
    runtime = undefined
    opening = undefined
    if (reason === 'deleted') {
      const args = { sessionId, ...(saved === undefined ? {} : { state: saved }) }
      if (provider.delete === undefined) await provider.stop(args)
      else await provider.delete(args)
      await store.clear?.()
    } else {
      await provider.stop({ sessionId, ...(saved === undefined ? {} : { state: saved }) })
    }
  }

  return {
    providerName: provider.name,
    runtime: open,
    files: async () => (await open()).files,
    processes: async () => (await open()).processes,
    root: async () => (await open()).workspaceRoot,
    touch: () => {
      if (runtime !== undefined) scheduleIdle()
    },
    end,
    close: () => end('completed'),
  }
}
