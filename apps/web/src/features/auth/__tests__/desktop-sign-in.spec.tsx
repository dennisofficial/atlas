import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

const replace = mock((_href: string) => {})
let search = ''
mock.module('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/sign-in',
  useSearchParams: () => new URLSearchParams(search),
}))

const realFetch = globalThis.fetch
let realOpen: typeof window.open
let opened: unknown[][]
let calls: string[]
let statuses: unknown[]

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await unregisterDom()
})
beforeEach(() => {
  opened = []
  realOpen = window.open
  window.open = ((...args: unknown[]) => {
    opened.push(args)
    return null
  }) as typeof window.open
  calls = []
  statuses = []
  search = ''
  replace.mockClear()
  globalThis.fetch = mock(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`
    calls.push(key)
    if (key === 'POST /desktop/auth/start') {
      return Response.json({
        authorizeUrl: 'https://byatlas.io/desktop/authorize?x=1',
      })
    }
    if (key === 'GET /desktop/auth/status')
      return Response.json(statuses.shift() ?? { state: 'pending' })
    return new Response('nope', { status: 404 })
  }) as unknown as typeof fetch
})
afterEach(() => {
  globalThis.fetch = realFetch
  window.open = realOpen
  Reflect.deleteProperty(window, 'atlasDesktop')
  document.body.innerHTML = ''
})

const mount = async () => {
  const { createRoot } = await import('react-dom/client')
  const { SignInForm } = await import('../sign-in-form')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<SignInForm />))
  await act(async () => {})
  return root
}

const click = async (label: string) => {
  const button = [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label),
  )
  await act(async () => button?.click())
  await act(async () => {})
}
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))

describe('desktop sign-in gating', () => {
  it('keeps the web form without the desktop bridge', async () => {
    await mount()
    expect(document.body.textContent).toContain('Continue with Google')
    expect(document.body.textContent).not.toContain('Continue in browser')
  })

  it('swaps in Continue in browser on desktop', async () => {
    Reflect.set(window, 'atlasDesktop', { vibrancy: false })
    await mount()
    expect(document.body.textContent).toContain('Continue in browser')
    expect(document.body.textContent).not.toContain('Continue with Google')
    expect(document.querySelector('input')).toBeNull()
  })
})

describe('desktop sign-in polling', () => {
  const desktopMount = async () => {
    Reflect.set(window, 'atlasDesktop', { vibrancy: false })
    const { DesktopSignIn } = await import('../desktop-sign-in')
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    await act(async () =>
      createRoot(container).render(
        <DesktopSignIn title="t" description="d" next={null} pollMs={5} />,
      ),
    )
  }

  it('shows the browser prompt, polls, and redirects to /threads when signed in', async () => {
    statuses = [{ state: 'pending' }, { state: 'signed-in', email: 'a@b.c' }]
    await desktopMount()
    await click('Continue in browser')
    expect(document.body.textContent).toContain('Finish signing in in your browser')
    expect(document.body.textContent).not.toContain('Enter this code')
    await wait(60)
    expect(calls.filter((c) => c === 'GET /desktop/auth/status').length).toBeGreaterThanOrEqual(2)
    expect(replace).toHaveBeenCalledWith('/threads')
  })

  it('brings the window to the front once signed in', async () => {
    const focused: string[] = []
    statuses = [{ state: 'signed-in', email: 'a@b.c' }]
    await desktopMount()
    Reflect.set(window, 'atlasDesktop', {
      vibrancy: false,
      focusWindow: () => focused.push('focus'),
    })
    await click('Continue in browser')
    await wait(40)
    expect(focused).toEqual(['focus'])
    expect(replace).toHaveBeenCalledWith('/threads')
  })

  it('opens the authorize page in the default browser', async () => {
    await desktopMount()
    await click('Continue in browser')
    expect(opened).toEqual([['https://byatlas.io/desktop/authorize?x=1', '_blank', 'noopener']])
    await click('Cancel')
  })

  it('cancel returns to the button', async () => {
    await desktopMount()
    await click('Continue in browser')
    await click('Cancel')
    expect(document.body.textContent).toContain('Continue in browser')
  })

  it('offers retry when sign-in times out', async () => {
    statuses = [{ state: 'expired' }]
    await desktopMount()
    await click('Continue in browser')
    await wait(40)
    expect(document.body.textContent).toContain('Sign-in timed out')
    expect(document.body.textContent).toContain('Try again')
    expect(replace).not.toHaveBeenCalled()
  })

  it('reports denial', async () => {
    statuses = [{ state: 'denied' }]
    await desktopMount()
    await click('Continue in browser')
    await wait(40)
    expect(document.body.textContent).toContain('Sign-in denied')
  })
})
