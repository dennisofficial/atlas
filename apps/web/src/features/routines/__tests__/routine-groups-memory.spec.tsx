import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { recallKeys } from '@/lib/remembered-keys'

import { COLLAPSED_ROUTINE_GROUPS_KEY, RoutineGroups } from '../routine-sidebar-list'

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

const groups = [
  { key: 'alpha', name: 'project-alpha', routines: [] },
  { key: 'beta', name: 'project-beta', routines: [] },
]

async function renderGroups() {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () =>
    root.render(<RoutineGroups groups={groups} activeRoutineId={null} now={0} />),
  )
  const headerOf = (name: string) => {
    const header = Array.from(host.querySelectorAll('button[aria-expanded]')).find(
      (button) => button.textContent === name,
    )
    if (!(header instanceof HTMLElement)) throw new Error(`header ${name} missing`)
    return header
  }
  return { headerOf, close: () => act(async () => root.unmount()) }
}

describe('routine sidebar groups', () => {
  it('keeps a collapsed project group collapsed after the list mounts again', async () => {
    const first = await renderGroups()
    await act(async () => first.headerOf('project-alpha').click())
    expect(recallKeys(COLLAPSED_ROUTINE_GROUPS_KEY)).toEqual(['alpha'])
    await first.close()

    const second = await renderGroups()
    try {
      expect(second.headerOf('project-alpha').getAttribute('aria-expanded')).toBe('false')
      expect(second.headerOf('project-beta').getAttribute('aria-expanded')).toBe('true')
    } finally {
      await second.close()
    }
  })
})
