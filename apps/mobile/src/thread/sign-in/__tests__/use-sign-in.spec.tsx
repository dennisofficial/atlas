import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { ECardBeginOutcome } from '@dltech/atlas-client/browser-return'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

const START_LINK = 'https://api.byatlas.io/return/start/st_ios'

const opened: string[] = []

mock.module('expo-web-browser', () => ({
  openAuthSessionAsync: async (startLink: string) => {
    opened.push(startLink)
    return { type: 'cancel' }
  },
  openBrowserAsync: async () => undefined,
}))

type Input = { sessionId: string; server: string; surface: string }

const begun: Input[] = []

const api = {
  mcpOauth: {
    beginForSession: {
      mutate: async (input: Input) => {
        begun.push(input)
        return { outcome: ECardBeginOutcome.Redirect, authorizationUrl: START_LINK }
      },
    },
  },
}

mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { useSignIn } = await import('../use-sign-in')

const landing: string[] = []

const mount = async (row: { id: string; sessionId: string; subject: string }) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  let control: ReturnType<typeof useSignIn> | null = null

  const Probe = () => {
    control = useSignIn(row)
    return null
  }

  await act(async () => root.render(<Probe />))

  return {
    control: () => {
      if (control === null) throw new Error('the sign-in control is not rendered')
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
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    landing.push(String(input))
    return new Response('', { status: 404 })
  }) as unknown as typeof fetch
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  begun.length = 0
  opened.length = 0
  landing.length = 0
})

describe('signing in again from a failed card on iOS', () => {
  it('begins for the session on the ios surface rather than messaging the agent', async () => {
    const mounted = await mount({ id: 'row-retry', sessionId: 'ses_1', subject: 'linear' })

    await mounted.run(() => mounted.control().handleSignIn())

    expect(begun).toEqual([{ sessionId: 'ses_1', server: 'linear', surface: 'ios' }])
    expect(opened).toHaveLength(1)
    expect(landing).toEqual([])
    await mounted.unmount()
  })

  it('marks the card as begun, so the failure it retries no longer wins', async () => {
    const mounted = await mount({ id: 'row-begun', sessionId: 'ses_1', subject: 'linear' })

    expect(mounted.control().begun).toBe(false)
    await mounted.run(() => mounted.control().handleSignIn())

    expect(mounted.control().begun).toBe(true)
    await mounted.unmount()
  })
})
