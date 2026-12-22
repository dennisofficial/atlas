import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { recallKeys } from '@/lib/remembered-keys'
import { emptyRepoTrackingIndex } from '@dltech/atlas-core'
import { SidebarProvider } from '@dltech/atlas-ui/components/sidebar'

import { COLLAPSED_PROJECTS_KEY } from '../collapsed-projects'
import { ThreadList } from '../shell-thread-list'
import { ThreadActionsContext } from '../thread-actions-context'
import { projectOf, sessionOf, threadOf } from './fixtures'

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

const entries = ['alpha', 'beta'].map((id) => ({
  project: projectOf(id),
  sessions: [sessionOf(threadOf({ id: `thr-${id}`, title: `thread ${id}` }))],
}))

async function renderList() {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <SidebarProvider>
        <ThreadActionsContext.Provider value={{ onToggleArchive: () => undefined }}>
          <ThreadList entries={entries} activeThreadId={null} tracking={emptyRepoTrackingIndex} />
        </ThreadActionsContext.Provider>
      </SidebarProvider>,
    ),
  )
  const headerOf = (name: string) => {
    const header = Array.from(host.querySelectorAll('button[aria-expanded]')).find(
      (button) => button.textContent === name,
    )
    if (!(header instanceof HTMLElement)) throw new Error(`header ${name} missing`)
    return header
  }
  return {
    headerOf,
    close: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

describe('collapsed projects', () => {
  it('keeps a collapsed project collapsed after the list mounts again', async () => {
    const first = await renderList()
    await act(async () => first.headerOf('project-alpha').click())
    expect(first.headerOf('project-alpha').getAttribute('aria-expanded')).toBe('false')
    await first.close()

    const second = await renderList()
    try {
      expect(second.headerOf('project-alpha').getAttribute('aria-expanded')).toBe('false')
      expect(second.headerOf('project-beta').getAttribute('aria-expanded')).toBe('true')
    } finally {
      await second.close()
    }
  })

  it('forgets a project once it is expanded again', async () => {
    window.localStorage.setItem(COLLAPSED_PROJECTS_KEY, JSON.stringify(['alpha', 'beta']))
    const list = await renderList()
    try {
      expect(list.headerOf('project-alpha').getAttribute('aria-expanded')).toBe('false')
      await act(async () => list.headerOf('project-alpha').click())
      expect(recallKeys(COLLAPSED_PROJECTS_KEY)).toEqual(['beta'])
    } finally {
      await list.close()
    }
  })

  it('ignores a malformed stored value', () => {
    window.localStorage.setItem(COLLAPSED_PROJECTS_KEY, '{"alpha":true}')
    expect(recallKeys(COLLAPSED_PROJECTS_KEY)).toEqual([])
    window.localStorage.setItem(COLLAPSED_PROJECTS_KEY, 'not json')
    expect(recallKeys(COLLAPSED_PROJECTS_KEY)).toEqual([])
  })
})
