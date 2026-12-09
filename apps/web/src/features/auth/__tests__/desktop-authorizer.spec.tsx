import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { trpcBodyOf } from '@dltech/atlas-api-router/testing'

const replace = mock((_href: string) => {})
const assign = mock((_href: string) => {})
let search = ''
mock.module('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/desktop/authorize',
  useSearchParams: () => new URLSearchParams(search),
}))

const realFetch = globalThis.fetch
const REDIRECT = 'http://127.0.0.1:5000/desktop/auth/callback'
let signedIn = false
let minted: unknown[] = []

const query = (redirect = REDIRECT) =>
  new URLSearchParams({
    redirect_uri: redirect,
    state: 'st',
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
  }).toString()

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperty(window, 'location', {
    value: {
      assign,
      origin: 'https://byatlas.io',
      href: 'https://byatlas.io/desktop/authorize',
      protocol: 'https:',
      hostname: 'byatlas.io',
      host: 'byatlas.io',
      pathname: '/desktop/authorize',
      search: '',
      hash: '',
    },
    configurable: true,
  })
})
afterAll(async () => {
  await unregisterDom()
})
beforeEach(() => {
  replace.mockClear()
  assign.mockClear()
  minted = []
  signedIn = false
  globalThis.fetch = mock(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/api/auth/get-session')) {
      return Response.json(signedIn ? { user: { name: 'a', email: 'a@b.c', image: null } } : null)
    }
    if (url.endsWith('/v1/trpc/desktopAuth.authorize')) {
      minted.push(trpcBodyOf(String(init?.body)))
      return Response.json({ result: { data: { code: 'the-code' } } })
    }
    return new Response('nope', { status: 404 })
  }) as unknown as typeof fetch
})
afterEach(() => {
  globalThis.fetch = realFetch
  document.body.innerHTML = ''
})

const mount = async (settled?: Promise<unknown>) => {
  const { createRoot } = await import('react-dom/client')
  const { DesktopAuthorizer } = await import('../desktop-authorizer')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => createRoot(container).render(<DesktopAuthorizer />))
  await act(async () => {
    await settled
  })
}

const nextCall = (fn: ReturnType<typeof mock>) =>
  new Promise<void>((resolve) => {
    fn.mockImplementationOnce(() => resolve())
  })

describe('DesktopAuthorizer', () => {
  it('redirects to the loopback with code and state when signed in', async () => {
    search = query()
    signedIn = true
    await mount(nextCall(assign))
    expect(minted).toEqual([
      { redirectUri: REDIRECT, codeChallenge: 'c'.repeat(43), codeChallengeMethod: 'S256' },
    ])
    expect(assign).toHaveBeenCalledWith(`${REDIRECT}?code=the-code&state=st`)
  })

  it('forces a Google sign-in even with an existing browser session', async () => {
    search = `${query()}&google_reauth=${'n'.repeat(43)}&google_start=1`
    signedIn = true
    const fetchBefore = globalThis.fetch
    let requested: unknown
    globalThis.fetch = mock(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (String(input).endsWith('/api/auth/sign-in/social')) {
        requested = JSON.parse(String(init?.body))
        return Response.json({ url: 'https://accounts.google.com/authorize' })
      }
      return fetchBefore(input, init)
    }) as unknown as typeof fetch
    await mount(nextCall(assign))
    expect(minted).toEqual([])
    expect(requested).toMatchObject({ provider: 'google' })
    expect(JSON.stringify(requested)).toContain('google_reauth=')
    expect(JSON.stringify(requested)).not.toContain('google_start=')
    expect(assign).toHaveBeenCalledWith('https://accounts.google.com/authorize')
  })

  it('passes Google confirmation to the API on the return leg', async () => {
    search = `${query()}&google_reauth=${'n'.repeat(43)}`
    signedIn = true
    await mount(nextCall(assign))
    expect(minted[0]).toMatchObject({ googleReauth: 'n'.repeat(43) })
  })

  it('sends a signed-out visitor to sign-in with next back to itself', async () => {
    search = query()
    await mount(nextCall(replace))
    expect(assign).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith(
      `/sign-in?next=${encodeURIComponent(`/desktop/authorize?${query()}`)}`,
    )
  })

  it('refuses a non-loopback redirect_uri', async () => {
    search = query('https://evil.test/desktop/auth/callback')
    signedIn = true
    await mount()
    expect(minted).toEqual([])
    expect(assign).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('invalid')
  })

  it('redirects the native app scheme with code and state', async () => {
    search = query('atlas://auth/callback')
    signedIn = true
    await mount(nextCall(assign))
    expect(minted[0]).toMatchObject({ redirectUri: 'atlas://auth/callback' })
    expect(assign).toHaveBeenCalledWith('atlas://auth/callback?code=the-code&state=st')
  })

  it('redirects a web-app callback with code and state', async () => {
    search = query('http://localhost:8081/auth/callback')
    signedIn = true
    await mount(nextCall(assign))
    expect(assign).toHaveBeenCalledWith(
      'http://localhost:8081/auth/callback?code=the-code&state=st',
    )
  })
})
