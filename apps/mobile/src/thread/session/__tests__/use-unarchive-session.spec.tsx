import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

type Input = { sessionId: string; archived: boolean }

const calls: Input[] = []
let settle: (() => void) | null = null
let reject: ((error: Error) => void) | null = null

const api = {
  sessions: {
    archive: {
      mutate: async (input: Input) => {
        calls.push(input)
        return new Promise<unknown>((resolve, fail) => {
          settle = () => resolve({})
          reject = fail
        })
      },
    },
  },
}

mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { useUnarchiveSession } = await import('../use-unarchive-session')

const mount = async (sessionId: string) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  let control: ReturnType<typeof useUnarchiveSession> | null = null

  const Probe = () => {
    control = useUnarchiveSession({ sessionId })
    return null
  }

  await act(async () => root.render(<Probe />))

  return {
    control: () => {
      if (control === null) throw new Error('the unarchive control is not rendered')
      return control
    },
    run: async (handler: () => void) => {
      await act(async () => {
        handler()
      })
    },
    unmount: async () => {
      await act(async () => root.unmount())
      container.remove()
    },
  }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  calls.length = 0
  settle = null
  reject = null
})

describe('unarchiving the session that is open', () => {
  it('asks the api to unarchive that session and nothing else', async () => {
    const mounted = await mount('ses_archived')

    await mounted.run(() => mounted.control().handleUnarchive())
    settle?.()
    await act(async () => undefined)

    expect(calls).toEqual([{ sessionId: 'ses_archived', archived: false }])
    expect(mounted.control().restored).toBe(true)
    await mounted.unmount()
  })

  it('holds the button pending until the api answers', async () => {
    const mounted = await mount('ses_archived')

    await mounted.run(() => mounted.control().handleUnarchive())
    expect(mounted.control().pending).toBe(true)

    settle?.()
    await act(async () => undefined)
    expect(mounted.control().pending).toBe(false)
    expect(mounted.control().failure).toBeNull()
    await mounted.unmount()
  })

  it('reports a failed unarchive and lets the operator try again', async () => {
    const mounted = await mount('ses_archived')

    await mounted.run(() => mounted.control().handleUnarchive())
    reject?.(new Error('offline'))
    await act(async () => undefined)

    expect(mounted.control().failure).toBe('Could not restore this session.')
    expect(mounted.control().pending).toBe(false)

    await mounted.run(() => mounted.control().handleUnarchive())
    expect(calls).toHaveLength(2)
    settle?.()
    await act(async () => undefined)
    await mounted.unmount()
  })
})
