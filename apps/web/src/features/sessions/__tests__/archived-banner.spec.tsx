import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'

import { ArchivedBanner } from '../archived-banner'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const mount = async (element: ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(element))
  return () => act(async () => root.unmount())
}

const restoreButton = () =>
  Array.from(document.body.querySelectorAll('button')).find(
    (button) => button.textContent === 'Restore',
  )

describe('ArchivedBanner', () => {
  it('says the session is archived and offers to restore it', async () => {
    await mount(<ArchivedBanner sessionId="ses-1" archived />)

    expect(document.body.textContent).toContain('This session is archived.')
    expect(restoreButton()).toBeDefined()
  })

  it('says the next message starts a new sandbox when the sandbox is gone', async () => {
    await mount(<ArchivedBanner sessionId="ses-1" archived sandboxRemoved />)

    expect(document.body.textContent).toContain('your next message starts a new sandbox')
  })

  it('renders nothing while the session is not archived', async () => {
    await mount(<ArchivedBanner sessionId="ses-1" archived={false} />)

    expect(document.body.textContent).toBe('')
    expect(restoreButton()).toBeUndefined()
  })

  it('restores the open session and reports it', async () => {
    const calls: { sessionId: string; archived: boolean }[] = []
    let restored = 0
    await mount(
      <ArchivedBanner
        sessionId="ses-1"
        archived
        restore={async (args) => {
          calls.push(args)
        }}
        onRestored={() => {
          restored += 1
        }}
      />,
    )

    await act(async () => restoreButton()?.click())

    expect(calls).toEqual([{ sessionId: 'ses-1', archived: false }])
    expect(restored).toBe(1)
  })
})
