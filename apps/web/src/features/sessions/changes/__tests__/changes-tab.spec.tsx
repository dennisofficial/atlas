import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { CloudApiError } from '@/lib/cloud-api'

import { paneValueFixture } from '../../panel/__tests__/fixture'
import { ESessionFileKind } from '../../panel/context-viewer-state'
import {
  changes,
  checkout,
  EPaneOpen,
  file,
  mount,
  opened,
  render,
  resetChangesTabState,
  restoreChangesTabModules,
  settle,
  unmountChangesTabRoots,
} from './changes-tab.fixture'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  restoreChangesTabModules()
  await unregisterDom()
})

beforeEach(() => resetChangesTabState())

afterEach(async () => unmountChangesTabRoots())

describe('ChangesTab', () => {
  it('says it is loading before the list answers', () => {
    expect(render()).toContain('Loading changes…')
  })

  it('says no snapshot exists yet, without promising anything', async () => {
    const text = (await mount()).textContent ?? ''
    expect(text).toContain('No changes yet')
    expect(text).not.toMatch(/coming|soon/i)
  })

  it('names the missing bucket when change storage answers 503', async () => {
    changes.answer = new CloudApiError({ message: 'no bucket configured', status: 503 })
    const text = (await mount()).textContent ?? ''
    expect(text).toContain('Change storage unavailable')
  })

  it('reports any other failure with its message', async () => {
    changes.answer = new CloudApiError({ message: 'the session is not yours', status: 403 })
    const text = (await mount()).textContent ?? ''
    expect(text).toContain('Changes unavailable')
    expect(text).toContain('the session is not yours')
  })

  it('shows the selected checkout', async () => {
    changes.answer = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [file()] }),
        checkout({ checkoutId: 'co-2', worktreePath: '/work/wt', files: [file()] }),
      ],
    }
    const container = await mount()
    const sections = container.querySelectorAll('[data-changes-checkout]')
    expect(sections).toHaveLength(1)
    expect(sections[0]?.getAttribute('data-changes-checkout')).toBe('co-1')
    expect(container.textContent).not.toContain('/work/wt')
  })

  it('keeps the select when the chosen checkout has no changes', async () => {
    changes.answer = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [] }),
        checkout({ checkoutId: 'co-2', worktreePath: '/work/wt', files: [file()] }),
      ],
    }
    const container = await mount()
    expect(container.querySelectorAll('[data-changes-checkout]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-checkout-select]')).toHaveLength(1)
    expect(container.textContent).toContain('No changes yet')
  })

  it('opens in the folder layout and switches to the flat one and back', async () => {
    changes.answer = { checkouts: [checkout({ files: [file()] })] }
    const container = await mount()
    const folder = () => container.querySelector('[data-changed-folder="src"]')
    const tree = container.querySelector('[aria-label="Group files by directory"]')
    const flat = container.querySelector('[aria-label="List files flat"]')
    if (!(tree instanceof HTMLElement) || !(flat instanceof HTMLElement)) {
      throw new Error('expected both layout controls')
    }
    expect(folder()).not.toBeNull()
    expect(tree.getAttribute('aria-pressed')).toBe('true')
    await act(async () => flat.click())
    expect(folder()).toBeNull()
    expect(flat.getAttribute('aria-pressed')).toBe('true')
    await act(async () => tree.click())
    expect(folder()).not.toBeNull()
    expect(tree.getAttribute('aria-pressed')).toBe('true')
  })

  it('remembers the chosen checkout', async () => {
    window.localStorage.setItem(
      'atlas:session-checkout',
      JSON.stringify({ 'ses-1': { checkoutId: 'co-2' } }),
    )
    changes.answer = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [file()] }),
        checkout({ checkoutId: 'co-2', worktreePath: '/work/wt', files: [file()] }),
      ],
    }
    const container = await mount()
    const sections = container.querySelectorAll('[data-changes-checkout]')
    expect(sections[0]?.getAttribute('data-changes-checkout')).toBe('co-2')
  })

  it('falls back to the first when the remembered id is gone', async () => {
    window.localStorage.setItem(
      'atlas:session-checkout',
      JSON.stringify({ 'ses-1': { checkoutId: 'co-gone' } }),
    )
    changes.answer = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [file()] }),
        checkout({ checkoutId: 'co-2', worktreePath: '/work/wt', files: [file()] }),
      ],
    }
    const container = await mount()
    const sections = container.querySelectorAll('[data-changes-checkout]')
    expect(sections[0]?.getAttribute('data-changes-checkout')).toBe('co-1')
  })

  it('opens a changed file in the viewer instead of expanding it inline', async () => {
    changes.answer = { checkouts: [checkout({ files: [file()] })] }
    const container = await mount()
    const row = container.querySelector('[data-changed-path="src/app.ts"]')
    if (!(row instanceof HTMLElement)) throw new Error('changed row missing')

    await act(async () => row.click())
    await settle()

    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({
      kind: ESessionFileKind.Changes,
      checkoutId: 'co-1',
      file: { path: 'src/app.ts' },
    })
    expect(container.querySelector('[data-diff-body]')).toBeNull()
    expect(row.hasAttribute('aria-expanded')).toBe(false)
  })

  it('opens the change held by the requested checkout in the viewer', async () => {
    changes.answer = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [file()] }),
        checkout({
          checkoutId: 'co-2',
          worktreePath: '/work/wt',
          files: [file({ path: 'src/b.ts' })],
        }),
      ],
    }
    const container = await mount({
      ...paneValueFixture(),
      openRequest: { kind: EPaneOpen.Changes, path: '/work/wt/src/b.ts', id: 1 },
    })
    const section = container.querySelector('[data-changes-checkout]')
    expect(section?.getAttribute('data-changes-checkout')).toBe('co-2')
    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({
      kind: ESessionFileKind.Changes,
      checkoutId: 'co-2',
      file: { path: 'src/b.ts' },
    })
    expect(container.querySelector('[data-diff-body]')).toBeNull()
  })

  it('falls through to the file view when no checkout has the change', async () => {
    changes.answer = { checkouts: [checkout({ files: [file()] })] }
    const requests: { kind: EPaneOpen; path: string }[] = []
    await mount({
      ...paneValueFixture(),
      openRequest: { kind: EPaneOpen.Changes, path: '/work/app/README.md', id: 2 },
      requestOpen: (request) => requests.push(request),
    })
    expect(requests).toEqual([{ kind: EPaneOpen.File, path: '/work/app/README.md' }])
  })

  it('sends a context path with no diff to the context view', async () => {
    changes.answer = { checkouts: [checkout({ files: [file()] })] }
    const requests: { kind: EPaneOpen; path: string }[] = []
    await mount({
      ...paneValueFixture(),
      openRequest: { kind: EPaneOpen.Changes, path: '$ATLAS_CONTEXT_DIR/plan.md', id: 3 },
      requestOpen: (request) => requests.push(request),
    })
    expect(requests).toEqual([{ kind: EPaneOpen.Context, path: '$ATLAS_CONTEXT_DIR/plan.md' }])
  })
})
