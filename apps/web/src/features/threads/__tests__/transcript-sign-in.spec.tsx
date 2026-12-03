import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { browserReturns, cardStates } from '@dltech/atlas-client/browser-return'
import { EReturnResult } from '@dltech/atlas-core'
import { EMcpOauthBeginOutcome } from '@dltech/atlas-wire/web'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { ETranscriptKind, type SignInItem } from '../data/transcript-items'
import { TranscriptSignIn } from '../transcript/transcript-sign-in'

const STALE_LINK = 'https://api.byatlas.io/return/start/st_stale'

const startLinkOf = (state: string): string => `https://api.byatlas.io/return/start/${state}`

type BeginInput = { sessionId: string; server: string; surface: string }
type BeginAnswer =
  | { outcome: EMcpOauthBeginOutcome.Redirect; authorizationUrl: string }
  | { outcome: EMcpOauthBeginOutcome.Connected }
  | { outcome: EMcpOauthBeginOutcome.Unsupported; reason: string }

const begun: BeginInput[] = []
let answer: BeginAnswer = {
  outcome: EMcpOauthBeginOutcome.Redirect,
  authorizationUrl: startLinkOf('st_fresh'),
}

const realApiClient = { ...(await import('@/lib/api-client')) }

mock.module('@/lib/api-client', () => ({
  cloudCall: <T,>(promise: Promise<T>): Promise<T> => promise,
  api: {
    mcpOauth: {
      beginForSession: {
        mutate: async (input: BeginInput) => {
          begun.push(input)
          return answer
        },
      },
    },
  },
}))

let nextId = 0

const itemOf = (extra: Partial<SignInItem> = {}): SignInItem => ({
  kind: ETranscriptKind.SignIn,
  id: `card-${(nextId += 1)}`,
  text: `sign in to the posthog MCP server: ${STALE_LINK}`,
  subject: 'posthog',
  title: 'PostHog',
  sessionId: 'ses_1',
  url: STALE_LINK,
  ...extra,
})

const mount = async (args: { item?: SignInItem } = {}) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<TranscriptSignIn item={args.item ?? itemOf()} />))
  return {
    text: (): string => document.body.textContent ?? '',
    click: async (label: string) => {
      const button = Array.from(document.body.querySelectorAll('button')).find(
        (element) => element.textContent === label,
      )
      if (button === undefined) throw new Error(`no "${label}" button`)
      await act(async () => button.click())
    },
    unmount: async () => act(async () => root.unmount()),
  }
}

beforeAll(() => {
  registerDom('https://byatlas.io/sessions/ses_1')
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('@/lib/api-client', () => realApiClient)
  await unregisterDom()
})

afterEach(() => {
  begun.length = 0
  answer = {
    outcome: EMcpOauthBeginOutcome.Redirect,
    authorizationUrl: startLinkOf('st_fresh'),
  }
  document.body.innerHTML = ''
  Reflect.deleteProperty(window, 'open')
  Reflect.deleteProperty(window, 'atlasDesktop')
})

describe('the sign-in card', () => {
  it('names the server and offers the sign-in while nothing has answered', async () => {
    const card = await mount()

    expect(card.text()).toContain('PostHog needs a sign-in')
    expect(card.text()).toContain('Sign in')
    expect(card.text()).not.toContain('api.byatlas.io')
    await card.unmount()
  })

  it('begins a sign-in for the session when it is tapped and opens the fresh link', async () => {
    const opened: unknown[][] = []
    Reflect.set(window, 'open', (...args: unknown[]) => {
      opened.push(args)
    })
    const card = await mount()

    await card.click('Sign in')

    expect(begun).toEqual([{ sessionId: 'ses_1', server: 'posthog', surface: 'web' }])
    expect(opened).toEqual([
      [`${startLinkOf('st_fresh')}?surface=web`, 'atlas-return-st_fresh', 'noopener,noreferrer'],
    ])
    await card.unmount()
  })

  it('never opens the link the card was stored with', async () => {
    const opened: string[] = []
    Reflect.set(window, 'open', (href: string) => {
      opened.push(href)
    })
    const card = await mount()

    await card.click('Sign in')

    expect(opened.join(' ')).not.toContain('st_stale')
    await card.unmount()
  })

  it('asks for the desktop surface on the Mac host', async () => {
    Reflect.set(window, 'open', () => undefined)
    Reflect.set(window, 'atlasDesktop', { vibrancy: true })
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    const card = await mount()

    await card.click('Sign in')
    globalThis.fetch = realFetch

    expect(begun[0]?.surface).toBe('desktop')
    await card.unmount()
  })

  it('says the server is signed in when the session already holds a sign-in', async () => {
    answer = { outcome: EMcpOauthBeginOutcome.Connected }
    const card = await mount()

    await card.click('Sign in')

    expect(card.text()).toContain('Signed in to PostHog')
    await card.unmount()
  })

  it('shows the reason when the api cannot begin the sign-in', async () => {
    answer = { outcome: EMcpOauthBeginOutcome.Unsupported, reason: 'posthog is not configured' }
    const card = await mount()

    await card.click('Sign in')

    expect(card.text()).toContain('Could not sign in to PostHog')
    expect(card.text()).toContain('posthog is not configured')
    await card.unmount()
  })

  it('keeps the attempt of a card across a remount', async () => {
    Reflect.set(window, 'open', () => undefined)
    const item = itemOf()
    const first = await mount({ item })
    await first.click('Sign in')
    await first.unmount()
    browserReturns.remember({
      state: 'st_fresh',
      outcome: { result: EReturnResult.Connected },
    })

    const second = await mount({ item })

    expect(second.text()).toContain('Signed in to PostHog')
    await second.unmount()
  })

  it('reads the result the return delivered while the card stays open', async () => {
    const item = itemOf()
    cardStates.remember({ key: item.id, state: 'st_returned' })
    browserReturns.remember({
      state: 'st_returned',
      outcome: { result: EReturnResult.Failed, reason: 'the provider refused the code' },
    })
    const card = await mount({ item })

    expect(card.text()).toContain('Could not sign in to PostHog')
    expect(card.text()).toContain('the provider refused the code')
    await card.unmount()
  })

  it('prefers the durable result over the one the browser brought back', async () => {
    const item = itemOf({ result: 'failed', reason: 'denied' })
    cardStates.remember({ key: item.id, state: 'st_durable' })
    browserReturns.remember({
      state: 'st_durable',
      outcome: { result: EReturnResult.Connected },
    })
    const card = await mount({ item })

    expect(card.text()).toContain('Could not sign in to PostHog')
    expect(card.text()).toContain('denied')
    expect(card.text()).not.toContain('Signed in to PostHog')
    await card.unmount()
  })

  it('says the server is signed in once the flow resolves', async () => {
    const card = await mount({
      item: itemOf({ result: 'connected', text: 'signed in to the posthog MCP server' }),
    })

    expect(card.text()).toContain('Signed in to PostHog')
    expect(card.text()).not.toContain('Sign in')
    await card.unmount()
  })

  it('signs in again directly when the operator retries a failed card', async () => {
    const opened: unknown[][] = []
    Reflect.set(window, 'open', (...args: unknown[]) => {
      opened.push(args)
    })
    const sent: string[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      sent.push(String(input))
      return new Response('', { status: 404 })
    }) as unknown as typeof fetch
    const card = await mount({ item: itemOf({ result: 'failed', reason: 'denied' }) })

    await card.click('Try again')
    globalThis.fetch = realFetch

    expect(begun).toEqual([{ sessionId: 'ses_1', server: 'posthog', surface: 'web' }])
    expect(opened).toEqual([
      [`${startLinkOf('st_fresh')}?surface=web`, 'atlas-return-st_fresh', 'noopener,noreferrer'],
    ])
    expect(sent).toEqual([])
    await card.unmount()
  })
})
