import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EChangeFileStatus } from '@dltech/atlas-protocol'
import { act } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { ESessionFileKind } from '../context-viewer-state'
import {
  AUDIT_PATH,
  expectLeavesAfterAnimation,
  mounted,
  mountViewer,
  REPORT_PATH,
  viewed,
  viewerOf,
} from './context-viewer.fixture'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => window.localStorage.clear())

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await act(async () => unmount())
  window.localStorage.clear()
})

describe('SessionFileViewer', () => {
  it('shows nothing until a file is viewed', async () => {
    const { container } = await mountViewer()
    expect(viewerOf(container)).toBeNull()
  })

  it('shows the viewed file and swaps to the next one in place', async () => {
    const { container, view } = await mountViewer()

    await view('plan.md')
    expect(viewed(container)).toBe('plan.md')
    expect(container.textContent).toContain('Body of plan.md')

    await view('docs/notes.md')
    expect(viewed(container)).toBe('docs/notes.md')
    expect(container.textContent).toContain('Body of docs/notes.md')
  })

  it('renders markdown by default and shows the source on request', async () => {
    const { container, view } = await mountViewer()
    await view('heading.md')

    expect(container.querySelector('h1')?.textContent).toBe('Big title')

    const source = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Source',
    )
    await act(async () => {
      source?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(container.querySelector('h1')).toBeNull()
    expect(container.textContent).toContain('# Big title')
  })

  it('shows an image centred with zoom controls', async () => {
    const { container, view } = await mountViewer()
    await view('shot.png')

    const stage = container.querySelector('[data-image-zoom-stage]')
    expect(stage?.className).toContain('items-center')
    expect(stage?.className).toContain('justify-center')
    expect(stage?.querySelector('img')?.getAttribute('src')).toBe('https://signed.test/shot')
    expect(container.querySelector('[role="toolbar"][aria-label="Zoom"]')).not.toBeNull()
  })

  it('closes from the close button', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    await expectLeavesAfterAnimation(container)
  })

  it('closes on Escape', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    await expectLeavesAfterAnimation(container)
  })

  it('closes when the viewed file is picked again, and switches on another one', async () => {
    const { container, toggle } = await mountViewer()
    await toggle('plan.md')
    await toggle('docs/notes.md')
    expect(viewed(container)).toBe('docs/notes.md')

    await toggle('docs/notes.md')

    await expectLeavesAfterAnimation(container)
  })

  it('keeps showing the leaving file until its exit animation ends', async () => {
    const { container, view, toggle } = await mountViewer()
    await view('plan.md')
    await toggle('plan.md')

    expect(viewed(container)).toBe('plan.md')
    expect(viewerOf(container)?.hasAttribute('data-leaving')).toBe(true)

    await view('docs/notes.md')

    expect(viewerOf(container)?.hasAttribute('data-leaving')).toBe(false)
    expect(viewed(container)).toBe('docs/notes.md')
  })

  it('offers a copy of a text file and a download of a media file in the header', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')
    expect(container.querySelector('header [aria-label="Copy content"]')).not.toBeNull()
    expect(container.querySelector('header a[download]')).toBeNull()

    await view('shot.png')
    const download = container.querySelector('header a[download]')
    expect(download?.getAttribute('href')).toBe('https://signed.test/shot-download')
    expect(download?.getAttribute('aria-label')).toBe('Download shot.png')
    expect(container.querySelector('header [aria-label="Copy content"]')).toBeNull()
  })

  it('stays open over the transcript while the details card is hidden', async () => {
    const { container, view } = await mountViewer({ reserveDetails: false })
    await view('plan.md')
    const viewer = viewerOf(container)
    expect(viewer).not.toBeNull()
    expect(viewer?.className.split(' ')).not.toContain('hidden')
    expect(viewer?.className.split(' ')).toContain('right-3')
    expect(viewer?.className).not.toContain('@min-[64rem]:right-[21.5rem]')
  })

  it('reserves the details card width only while it is shown', async () => {
    const { container, view } = await mountViewer({ reserveDetails: true })
    await view('plan.md')
    expect(viewerOf(container)?.className.split(' ')).toContain('right-3')
    expect(viewerOf(container)?.className).toContain('@min-[64rem]:right-[21.5rem]')
  })

  it('stays visible at a mobile width instead of hiding itself', async () => {
    const width = window.innerWidth
    window.innerWidth = 420
    try {
      const { container, view } = await mountViewer()
      await view('plan.md')
      const viewer = viewerOf(container)
      expect(viewer).not.toBeNull()
      expect(viewer?.className.split(' ')).not.toContain('hidden')
    } finally {
      window.innerWidth = width
    }
  })

  it('switches between context, workspace and changed targets in one dialog', async () => {
    const { container, view, open } = await mountViewer()
    await view('plan.md')
    expect(viewerOf(container)?.getAttribute('data-session-file-kind')).toBe('context')

    await open({ kind: ESessionFileKind.Workspace, checkoutId: 'co-1', path: 'src/app.ts' })
    expect(container.querySelectorAll('[data-session-file-viewer]')).toHaveLength(1)
    expect(viewerOf(container)?.getAttribute('data-session-file-kind')).toBe('workspace')
    expect(container.textContent).toContain('app.ts')

    await open({
      kind: ESessionFileKind.Changes,
      checkoutId: 'co-1',
      file: {
        path: 'src/app.ts',
        oldPath: null,
        status: EChangeFileStatus.Deleted,
        additions: 0,
        deletions: 1,
        binary: false,
        size: 0,
        baseHash: 'base',
        currentHash: null,
      },
    })
    expect(container.querySelectorAll('[data-session-file-viewer]')).toHaveLength(1)
    expect(viewerOf(container)?.getAttribute('data-session-file-kind')).toBe('changes')
    expect(container.textContent).toContain('Deleted file')
  })

  it('moves focus into the viewer and returns it to the opener on close', async () => {
    const { container, view } = await mountViewer()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()

    await view('plan.md')
    expect(document.activeElement).toBe(viewerOf(container))

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await expectLeavesAfterAnimation(container)
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('reopens the viewed context file on the next mount of the same session only', async () => {
    const first = await mountViewer({ sessionId: 'ses-a' })
    await first.view('plan.md')
    for (const unmount of mounted.splice(0)) await act(async () => unmount())

    const again = await mountViewer({ sessionId: 'ses-a' })
    expect(viewed(again.container)).toBe('plan.md')

    const other = await mountViewer({ sessionId: 'ses-b' })
    expect(viewed(other.container)).toBeNull()
  })

  it('forgets the context file once a workspace target replaces it', async () => {
    const first = await mountViewer({ sessionId: 'ses-c' })
    await first.view('plan.md')
    await first.open({ kind: ESessionFileKind.Workspace, checkoutId: 'co-1', path: 'src/app.ts' })
    for (const unmount of mounted.splice(0)) await act(async () => unmount())

    const again = await mountViewer({ sessionId: 'ses-c' })
    expect(viewed(again.container)).toBeNull()
  })

  it('opens a linked file in the same viewer, relative to the open file', async () => {
    const { container, view } = await mountViewer()
    await view(REPORT_PATH)

    const link = [...container.querySelectorAll('a')].find(
      (anchor) => anchor.textContent === 'audit',
    )
    expect(link?.getAttribute('href')).toBe('../evidence/cpu-benchmark/audit.json')

    await act(async () => {
      link?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    expect(viewed(container)).toBe(AUDIT_PATH)
    expect(container.textContent).toContain('"score": 97')
  })
})
