import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import type { ProfileAction, ProfileControls, SitePermission } from '../../profile-types'
import { PermissionList } from '../lists'
import { ALWAYS_ALLOWED_PERMISSIONS, PROMPTED_PERMISSIONS } from '../permissions'
import { byLabel, click, controlsOf, mount, unmount } from './harness'

const SITE = 'https://example.com'

let root: Root | undefined
let host: HTMLElement
let actions: ProfileAction[] = []

const render = async (controls: ProfileControls, address = `${SITE}/docs`) => {
  const mounted = await mount(
    <PermissionList controls={controls} onNavigate={() => undefined} address={address} />,
  )
  root = mounted.root
  host = mounted.host
}

const withPermissions = (permissions: SitePermission[], busy = false) => {
  actions = []
  return controlsOf({ permissions, busy }, actions)
}

const macSource = async (): Promise<string> =>
  Bun.file(new URL('../../../../../../../../mac/pane-permissions.js', import.meta.url)).text()

const idsIn = (source: string, name: string): string[] => {
  const block = source.match(new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\)`))
  if (block?.[1] === undefined) return []
  return [...block[1].matchAll(/'([A-Za-z-]+)'/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  )
}

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})

afterAll(async () => unregisterDom())

beforeEach(() => {
  document.body.replaceChildren()
})

afterEach(async () => {
  if (root !== undefined) await unmount(root)
  root = undefined
})

describe('the permissions list', () => {
  it('lists the manageable permissions for the open site', async () => {
    await render(withPermissions([{ origin: SITE, permission: 'geolocation', allowed: false }]))
    expect(host.textContent).toContain('example.com')
    expect(host.textContent).toContain('Know your location')
    expect(
      byLabel(host, 'Block Know your location for example.com')?.getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('records a decision for the current origin', async () => {
    await render(withPermissions([{ origin: SITE, permission: 'geolocation', allowed: true }]))
    await click(byLabel(host, 'Block Know your location for example.com'))
    expect(actions).toEqual([
      { kind: 'permission', origin: SITE, permission: 'geolocation', allowed: false },
    ])
  })

  it('resets a recorded permission with Ask', async () => {
    await render(withPermissions([{ origin: SITE, permission: 'media', allowed: true }]))
    await click(byLabel(host, 'Ask Use the camera and microphone for example.com'))
    expect(actions).toEqual([
      { kind: 'permission', origin: SITE, permission: 'media', allowed: null },
    ])
  })

  it('does nothing when the recorded decision is picked again', async () => {
    await render(withPermissions([{ origin: SITE, permission: 'geolocation', allowed: true }]))
    await click(byLabel(host, 'Allow Know your location for example.com'))
    expect(actions).toEqual([])
  })

  it('manages permissions recorded for another site', async () => {
    await render(
      withPermissions([
        { origin: 'https://notifications.test', permission: 'notifications', allowed: true },
      ]),
    )
    expect(host.textContent).toContain('notifications.test')
    await click(byLabel(host, 'Ask Send notifications for notifications.test'))
    expect(actions).toEqual([
      {
        kind: 'permission',
        origin: 'https://notifications.test',
        permission: 'notifications',
        allowed: null,
      },
    ])
  })

  it('explains what Ask does', async () => {
    await render(withPermissions([{ origin: SITE, permission: 'geolocation', allowed: true }]))
    expect(host.textContent).toContain('Ask forgets the choice')
  })

  it('teaches the empty state off a website', async () => {
    await render(withPermissions([]), 'about:blank')
    expect(host.textContent).toContain('No site permissions')
  })

  it('still manages recorded sites off a website', async () => {
    await render(
      withPermissions([{ origin: SITE, permission: 'geolocation', allowed: true }]),
      'about:blank',
    )
    expect(host.textContent).toContain('example.com')
    expect(host.textContent).toContain('not a website')
  })

  it('disables the decision buttons while a request is in flight', async () => {
    await render(
      withPermissions([{ origin: SITE, permission: 'geolocation', allowed: true }], true),
    )
    expect(
      byLabel(host, 'Ask Know your location for example.com')?.getAttribute('disabled'),
    ).not.toBeNull()
  })

  it('matches the manageable permission set the Mac enforces', async () => {
    const source = await macSource()
    expect(PROMPTED_PERMISSIONS.map((entry) => entry.id).sort()).toEqual(
      idsIn(source, 'PROMPTED').sort(),
    )
    const granted = new Set(idsIn(source, 'GRANTED'))
    for (const id of PROMPTED_PERMISSIONS.map((entry) => entry.id)) {
      expect(granted.has(id)).toBe(false)
    }
    expect([...granted].sort()).toEqual([...ALWAYS_ALLOWED_PERMISSIONS].sort())
  })
})
