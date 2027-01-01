import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { EChangeFileStatus } from '@dltech/atlas-protocol'
import { ESessionFileKind } from '../../panel/context-viewer-state'
import {
  attachedValue,
  browsed,
  changes,
  checkout,
  folders,
  mount,
  mountFailingTree,
  names,
  opened,
  resetFilesTabState,
  restoreFilesTabModules,
  settle,
  sources,
  unmountFilesTabRoots,
  valueOf,
  withOpen,
  wrap,
} from './files-tab.fixture'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  restoreFilesTabModules()
  window.localStorage.clear()
  await unregisterDom()
})

beforeEach(() => resetFilesTabState())

afterEach(async () => unmountFilesTabRoots())

describe('FilesTab', () => {
  it('shows the disconnected panel and browses nothing while parked', () => {
    browsed.length = 0
    const html = renderToStaticMarkup(wrap(valueOf(false)))
    expect(html).toContain('Disconnected')
    expect(html).toContain('Wake pod')
    expect(browsed).toHaveLength(0)
  })

  it('shows a waking state, and browses nothing, while the pod runs without a holder', async () => {
    const host = await mount(attachedValue())
    expect(host.innerHTML).not.toContain('Disconnected')
    expect(host.textContent).toContain('Waking the pod…')
    expect(browsed).toEqual([])
  })

  it('stops waking and offers a retry when no host picks the pod up in time', async () => {
    const host = await mount(attachedValue(), undefined, 5)
    expect(host.textContent).toContain('Pod not ready')
    expect(host.textContent).toContain('Try again')
    expect(host.textContent).not.toContain('Waking the pod…')
    expect(browsed).toEqual([])
  })

  it('renders the live tree once the pod is awake', async () => {
    const host = await mount(valueOf(true))
    expect(browsed).toEqual([''])
    expect(host.textContent).toContain('src')
  })

  it('asks for the selected checkout and nothing else', async () => {
    const host = await mount(valueOf(true))
    expect(sources[0]).toEqual({ sessionId: 'ses-1', checkoutId: 'co-1' })
    expect(host.textContent).toContain('src')
  })

  it('reads the chosen checkout after the dropdown changes', async () => {
    changes.answer = {
      checkouts: [checkout({ checkoutId: 'co-1' }), checkout({ checkoutId: 'co-2' })],
    }
    const host = await mount(valueOf(true), { checkoutId: 'co-2' })
    const pick = host.querySelector('[data-pick-checkout]')
    if (!(pick instanceof HTMLElement)) throw new Error('picker missing')
    sources.length = 0
    await act(async () => pick.click())
    await settle()
    expect(sources.at(0)).toEqual({ sessionId: 'ses-1', checkoutId: 'co-2' })
  })

  it('drops the old checkout listing when the dropdown changes', async () => {
    changes.answer = {
      checkouts: [checkout({ checkoutId: 'co-1' }), checkout({ checkoutId: 'co-2' })],
    }
    names.set('co-1', 'old-dir')
    names.set('co-2', 'new-dir')
    const host = await mount(valueOf(true), { checkoutId: 'co-2' })
    expect(host.textContent).toContain('old-dir')
    const pick = host.querySelector('[data-pick-checkout]')
    if (!(pick instanceof HTMLElement)) throw new Error('picker missing')
    await act(async () => pick.click())
    await settle()
    expect(host.textContent).toContain('new-dir')
    expect(host.textContent).not.toContain('old-dir')
  })

  it('marks a folder that holds changes before it is ever opened', async () => {
    folders.add('src')
    changes.answer = {
      checkouts: [
        checkout({
          files: [
            {
              path: 'src/client/index.ts',
              oldPath: null,
              status: EChangeFileStatus.Modified,
              additions: 1,
              deletions: 0,
              binary: false,
              size: 4,
              baseHash: 'base',
              currentHash: 'current',
            },
          ],
        }),
      ],
    }
    const host = await mount(valueOf(true))
    expect(browsed).toEqual([''])
    expect(host.querySelector('[data-files-tree]')?.textContent).toContain(
      'src, holds modified files',
    )
  })

  it('leaves a folder without changes unmarked', async () => {
    folders.add('src')
    const host = await mount(valueOf(true))
    expect(host.textContent).toContain('src')
    expect(host.textContent).not.toContain('holds modified files')
  })

  it('reports a failed tree instead of an empty one', async () => {
    const host = await mountFailingTree()
    expect(host.textContent).toContain('Files unavailable')
    expect(host.textContent).toContain('pod refused the listing')
  })

  it('reports no checkout yet, and reads nothing, when the session has none', async () => {
    changes.answer = { checkouts: [] }
    const host = await mount(valueOf(true))
    expect(host.textContent).toContain('No checkout yet')
    expect(host.textContent).toContain('Files appear once the workspace repository is ready.')
    expect(sources).toHaveLength(0)
    expect(browsed).toHaveLength(0)
  })

  it('opens a file request in the checkout that holds it', async () => {
    changes.answer = {
      checkouts: [checkout({ checkoutId: 'co-1' }), checkout({ checkoutId: 'co-2' })],
    }
    await mount(withOpen(valueOf(true), '/work/co-2/src/app.ts'))
    expect(sources).toContainEqual({ sessionId: 'ses-1', checkoutId: 'co-2' })
    expect(opened).toEqual([
      { kind: ESessionFileKind.Workspace, checkoutId: 'co-2', path: 'src/app.ts' },
    ])
  })

  it('opens a picked file in the viewer host and keeps the tree full width', async () => {
    const host = await mount(valueOf(true))
    const fileButton = () =>
      [...host.querySelectorAll('[data-files-tree] button')].find(
        (button) => button.textContent === 'src',
      )

    await act(async () => fileButton()?.click())
    await settle()
    expect(opened).toEqual([{ kind: ESessionFileKind.Workspace, checkoutId: 'co-1', path: 'src' }])
    expect(host.querySelector('[data-files-open]')).toBeNull()
    expect(host.querySelector('[data-files-tree]')?.className).not.toContain('@min-[40rem]:w-72')

    await act(async () => fileButton()?.click())
    await settle()
    expect(opened).toHaveLength(1)
  })

  it('never renders file content inside the files tab', async () => {
    const host = await mount(withOpen(valueOf(true), 'src'))
    expect(host.querySelector('[data-files-open]')).toBeNull()
    expect(host.querySelector('[data-context-file]')).toBeNull()
  })
})
