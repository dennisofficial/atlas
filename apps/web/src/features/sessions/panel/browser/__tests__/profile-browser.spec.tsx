import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { toast } from 'sonner'

import { resetPreviewBrowsers } from '@/features/threads/data/preview-browser/use-preview-browser'
import { resetPaneAvailability } from '@/features/threads/panel/preview/desktop/pane-client'
import { resetPaneStates } from '@/features/threads/panel/preview/desktop/pane-state'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { ProfileBrowser, ScopedBrowser } from '../profile-browser'
import { profileBridge, scopeOf, type ProfileBridge } from '../profile-bridge'
import type { ProfileSnapshot } from '../profile-types'

const browser = { sessionId: 's1', ports: [], loaded: true }

const snapshot = (
  profileId: string,
  overrides: Partial<ProfileSnapshot> = {},
): ProfileSnapshot => ({
  profiles: [
    { id: 'p1', name: 'Work' },
    { id: 'p2', name: 'Personal' },
  ],
  profileId,
  defaultId: profileId,
  bookmarks: [],
  history: [],
  downloads: [],
  permissions: [],
  ...overrides,
})

type BridgeRequest = Parameters<ProfileBridge['browserProfile']>[0]
type BridgeAnswer = ProfileSnapshot | { error: string } | null
type Change = { profileId: string | null; error?: string }

let listeners = new Set<(change: Change) => void>()
let requests: BridgeRequest[] = []
let answer: BridgeAnswer = null
let defer = false
let pending: Array<(value: BridgeAnswer) => void> = []
let bridge: ProfileBridge

const buildBridge = (): ProfileBridge => ({
  browserProfile: (request) => {
    requests.push(request)
    if (defer) return new Promise((resolve) => pending.push(resolve))
    return Promise.resolve(answer)
  },
  onProfileChanged: (listener) => {
    listeners.add(listener)
  },
  offProfileChanged: (listener) => {
    listeners.delete(listener)
  },
})

let root: Root | undefined

const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 30)))

const mount = async (node: ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(node))
  await settle()
}

const unmount = async () => {
  await act(async () => root?.unmount())
  root = undefined
}

const show = () =>
  mount(<ScopedBrowser bridge={bridge} scope="group:g1" scopeName="Beta" browser={browser} />)

const trigger = () =>
  [...document.querySelectorAll('button')].find((button) =>
    (button.getAttribute('aria-label') ?? '').startsWith('Browser profile:'),
  ) as HTMLButtonElement | undefined

const shownProfile = () => trigger()?.getAttribute('aria-label')?.replace('Browser profile: ', '')

const menu = () => document.querySelector<HTMLElement>('[data-slot="popover-content"][data-open]')

const menuButton = (label: string) =>
  [...(menu()?.querySelectorAll('button') ?? [])].find((button) =>
    (button.textContent ?? '').includes(label),
  ) as HTMLButtonElement | undefined

const openMenu = async () => {
  const button = trigger()
  if (button === undefined) throw new Error('no profile trigger')
  await act(async () => {
    button.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))
    button.click()
  })
  await settle()
}

const press = async (button: HTMLElement | undefined, label: string) => {
  if (button === undefined) throw new Error(`no button ${label}`)
  await act(async () => button.click())
  await settle()
}

const pressNamed = async (label: string) => {
  const button = [...document.querySelectorAll('button')].find((held) =>
    (held.textContent ?? '').includes(label),
  )
  await press(button, label)
}

const change = async (next: Change) => {
  await act(async () => {
    for (const listener of [...listeners]) listener(next)
  })
  await settle()
}

const release = async (index: number, value: BridgeAnswer) => {
  await act(async () => {
    pending[index]?.(value)
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  })
  await settle()
}

const originalFetch = globalThis.fetch

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  globalThis.fetch = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  await unregisterDom()
})

beforeEach(() => {
  document.body.replaceChildren()
  window.localStorage.clear()
  resetPreviewBrowsers()
  resetPaneStates()
  resetPaneAvailability()
  listeners = new Set()
  requests = []
  answer = snapshot('p1')
  defer = false
  pending = []
  bridge = buildBridge()
})

afterEach(async () => {
  await unmount()
  document.body.replaceChildren()
  Reflect.deleteProperty(window, 'atlasDesktop')
})

describe('scopeOf', () => {
  it('scopes to the session, its project, or the group that holds it', () => {
    expect(scopeOf({ sessionId: 's1', project: undefined, groups: [] })).toEqual({
      scope: 'session:s1',
      scopeName: 'this session',
    })
    expect(
      scopeOf({ sessionId: 's1', project: { id: 'p1', name: 'Alpha', groupId: null }, groups: [] }),
    ).toEqual({ scope: 'project:p1', scopeName: 'Alpha' })
    expect(
      scopeOf({
        sessionId: 's1',
        project: { id: 'p1', name: 'Alpha', groupId: 'g1' },
        groups: [{ id: 'g1', name: 'Beta' }],
      }),
    ).toEqual({ scope: 'group:g1', scopeName: 'Beta' })
    expect(
      scopeOf({ sessionId: 's1', project: { id: 'p1', name: 'Alpha', groupId: 'g9' }, groups: [] }),
    ).toEqual({ scope: 'group:g9', scopeName: 'this group' })
  })
})

describe('profileBridge', () => {
  it('needs a host that can read and report profile changes', () => {
    expect(profileBridge()).toBeUndefined()
    Reflect.set(window, 'atlasDesktop', { browserProfile: () => null })
    expect(profileBridge()).toBeUndefined()
    const host = {
      browserProfile: () => null,
      onProfileChanged: () => undefined,
      offProfileChanged: () => undefined,
    }
    Reflect.set(window, 'atlasDesktop', host)
    expect(profileBridge()).toBe(host)
  })
})

describe('ScopedBrowser against the real browser tab', () => {
  it('shows a loading state, then the profile scoped to the session', async () => {
    defer = true
    await show()
    expect(document.querySelector('[role="status"]')).not.toBeNull()
    expect(requests[0]).toMatchObject({ kind: 'read', scope: 'group:g1', sessionId: 's1' })
    await release(0, snapshot('p1'))
    expect(shownProfile()).toBe('Work')
  })

  it('fails closed when unreachable and when the host reports an error', async () => {
    answer = null
    await show()
    expect(document.body.textContent).toContain('Could not load the browser profile')
    expect(trigger()).toBeUndefined()
    answer = snapshot('p1')
    await pressNamed('Retry')
    expect(shownProfile()).toBe('Work')
    await unmount()
    answer = { error: 'no profile service' }
    await show()
    expect(document.body.textContent).toContain('Could not load the browser profile')
  })

  it('selects a profile for this session instead of assigning it', async () => {
    await show()
    expect(requests).toHaveLength(1)
    answer = snapshot('p2')
    await openMenu()
    await press(menuButton('Personal'), 'Personal')
    expect(requests.at(-1)).toMatchObject({ kind: 'select', id: 'p2', sessionId: 's1' })
    expect(shownProfile()).toBe('Personal')
  })

  it('offers to make the switched profile the scope default, and hides it once it is', async () => {
    answer = snapshot('p2', { defaultId: 'p1' })
    await show()
    await openMenu()
    expect(menuButton('Use Personal for Beta')).toBeDefined()
    answer = snapshot('p2', { defaultId: 'p2' })
    await press(menuButton('Use Personal for Beta'), 'Use Personal for Beta')
    expect(requests.at(-1)).toMatchObject({ kind: 'assign', id: 'p2', sessionId: 's1' })
    await openMenu()
    expect(menuButton('Use Personal for Beta')).toBeUndefined()
  })

  it('refreshes for the active or a cleared profile, dropping a stale reply', async () => {
    await show()
    expect(requests).toHaveLength(1)
    await change({ profileId: 'p2' })
    expect(requests).toHaveLength(1)
    await change({ profileId: 'p1' })
    expect(requests).toHaveLength(2)
    defer = true
    await change({ profileId: null })
    await change({ profileId: null })
    await release(1, snapshot('p2'))
    expect(shownProfile()).toBe('Personal')
    await release(0, snapshot('p1'))
    expect(shownProfile()).toBe('Personal')
  })

  it('keeps the tabs and reports an error when an update fails', async () => {
    const error = spyOn(toast, 'error').mockImplementation(() => 'id')
    await show()
    answer = { error: 'lock failed' }
    await openMenu()
    await press(menuButton('Personal'), 'Personal')
    expect(document.body.textContent).not.toContain('Could not load the browser profile')
    expect(shownProfile()).toBe('Work')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('stops listening to the host when the browser unmounts', async () => {
    await show()
    expect(listeners.size).toBe(1)
    await unmount()
    expect(listeners.size).toBe(0)
  })
})

describe('ProfileBrowser on an older host', () => {
  it('renders the plain browser when the host has no profile API', async () => {
    Reflect.set(window, 'atlasDesktop', {})
    await mount(<ProfileBrowser projectId={undefined} {...browser} />)
    expect(trigger()).toBeUndefined()
    expect(document.querySelector('input')).not.toBeNull()
  })
})
