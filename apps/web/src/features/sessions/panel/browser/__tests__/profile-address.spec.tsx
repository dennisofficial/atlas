import { afterAll, beforeAll, expect, test } from 'bun:test'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { ProfileAddress } from '../profile-address'
import { byLabel, click, controlsOf, mount, unmount } from '../library/__tests__/harness'

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})

afterAll(async () => unregisterDom())

test('clicking inside site settings does not also open the address menu', async () => {
  const { host, root } = await mount(
    <ProfileAddress
      title="Docs"
      address="https://example.com/"
      ports={[]}
      inputRef={null}
      controls={controlsOf({ history: [{ title: 'Atlas', url: 'https://byatlas.io/', at: 1 }] })}
      onNavigate={() => undefined}
    />,
  )
  try {
    await click(byLabel(host, 'Site permissions'))
    const heading = document.querySelector('[data-slot="popover-title"]')
    expect(heading?.textContent).toBe('Site permissions')
    await click(heading)
    expect(byLabel(host, 'Address')?.getAttribute('aria-expanded')).toBe('false')
  } finally {
    await unmount(root)
    host.remove()
  }
})
