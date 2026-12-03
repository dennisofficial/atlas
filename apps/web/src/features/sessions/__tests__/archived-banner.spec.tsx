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

const unarchiveButton = () =>
  Array.from(document.body.querySelectorAll('button')).find(
    (button) => button.textContent === 'Unarchive',
  )

describe('ArchivedBanner', () => {
  it('says the session is archived and offers to unarchive it', async () => {
    await mount(<ArchivedBanner sessionId="ses-1" archived />)

    expect(document.body.textContent).toContain('This session is archived.')
    expect(unarchiveButton()).toBeDefined()
  })

  it('renders nothing while the session is not archived', async () => {
    await mount(<ArchivedBanner sessionId="ses-1" archived={false} />)

    expect(document.body.textContent).toBe('')
    expect(unarchiveButton()).toBeUndefined()
  })

  it('unarchives the open session when the button is clicked', async () => {
    const calls: { sessionId: string; archived: boolean }[] = []
    await mount(
      <ArchivedBanner
        sessionId="ses-1"
        archived
        unarchive={async (args) => {
          calls.push(args)
        }}
      />,
    )

    await act(async () => unarchiveButton()?.click())

    expect(calls).toEqual([{ sessionId: 'ses-1', archived: false }])
  })
})
