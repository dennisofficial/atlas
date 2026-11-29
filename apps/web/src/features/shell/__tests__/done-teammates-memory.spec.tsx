import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { SidebarProvider } from '@dltech/atlas-ui/components/sidebar'

import { OPEN_DONE_GROUPS_KEY, TeammateList } from '../shell-teammate-folder'
import { ThreadActionsContext } from '../thread-actions-context'
import { agoIso, sessionOf, threadOf } from './fixtures'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  window.localStorage.clear()
})

const parent = threadOf({ id: 'thr-parent', title: 'parent' })
const sessions = [
  sessionOf(threadOf({ id: 'thr-active', title: 'still working' })),
  sessionOf(threadOf({ id: 'thr-done', title: 'finished mate', archivedAt: agoIso(2) })),
]

async function renderTeammates({ activeThreadId = null }: { activeThreadId?: string | null } = {}) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <SidebarProvider>
        <ThreadActionsContext.Provider value={{ onToggleArchive: () => undefined }}>
          <TeammateList
            sessions={sessions}
            parent={parent}
            projectName="project"
            activeThreadId={activeThreadId}
          />
        </ThreadActionsContext.Provider>
      </SidebarProvider>,
    ),
  )
  const doneToggle = () => {
    const toggle = Array.from(host.querySelectorAll('button[aria-expanded]')).find((button) =>
      button.textContent?.startsWith('Done'),
    )
    if (!(toggle instanceof HTMLElement)) throw new Error('Done toggle missing')
    return toggle
  }
  return {
    doneToggle,
    showsDone: () => host.textContent?.includes('finished mate') ?? false,
    close: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

describe('Done teammates group', () => {
  it('keeps an opened Done group open after the list mounts again', async () => {
    const first = await renderTeammates()
    expect(first.showsDone()).toBe(false)
    await act(async () => first.doneToggle().click())
    expect(first.showsDone()).toBe(true)
    await first.close()

    const second = await renderTeammates()
    try {
      expect(second.doneToggle().getAttribute('aria-expanded')).toBe('true')
      expect(second.showsDone()).toBe(true)
    } finally {
      await second.close()
    }
  })

  it('opens for an active Done teammate and closes for good when toggled', async () => {
    const first = await renderTeammates({ activeThreadId: 'thr-done' })
    expect(first.showsDone()).toBe(true)
    await act(async () => first.doneToggle().click())
    expect(first.showsDone()).toBe(false)
    expect(window.localStorage.getItem(OPEN_DONE_GROUPS_KEY)).toBe('[]')
    await first.close()

    const second = await renderTeammates()
    try {
      expect(second.showsDone()).toBe(false)
    } finally {
      await second.close()
    }
  })
})
