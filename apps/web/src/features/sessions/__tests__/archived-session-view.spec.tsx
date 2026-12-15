import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'

import { ArchivedShell } from '../archived-session-view'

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

describe('ArchivedShell', () => {
  it('shows the title, a read-only marker and restore, and no composer', async () => {
    await mount(
      <ArchivedShell
        sessionId="ses-1"
        title="Archived chat"
        sandboxRemoved={false}
        onRestored={() => undefined}
      >
        <p>Transcript</p>
      </ArchivedShell>,
    )

    expect(document.body.textContent).toContain('Archived chat')
    expect(document.body.textContent).toContain('Read only')
    expect(document.body.textContent).toContain('Transcript')
    expect(document.querySelector('[data-session-read-only]')).not.toBeNull()
    expect(document.querySelector('textarea')).toBeNull()
    const restore = Array.from(document.body.querySelectorAll('button')).find(
      (button) => button.textContent === 'Restore',
    )
    expect(restore).toBeDefined()
  })
})
