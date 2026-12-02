import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { EChangeFileStatus, type ChangedFile } from '@dltech/atlas-protocol'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => ({ checkouts: [] }),
  fetchChangeContent: async () => ({
    url: 'https://signed.test/current',
    hash: 'current',
    size: 4,
    validUntil: 0,
  }),
}))

const { DiffBody } = await import('../diff-body')

const realFetch = globalThis.fetch

const file = (overrides: Partial<ChangedFile> = {}): ChangedFile => ({
  path: 'src/app.ts',
  oldPath: null,
  status: EChangeFileStatus.Modified,
  additions: 1,
  deletions: 1,
  binary: false,
  size: 4,
  baseHash: 'base',
  currentHash: 'current',
  ...overrides,
})

const roots = new Set<Root>()

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async () => new Response('a\nb\n')) as typeof fetch
})

afterAll(async () => {
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
  globalThis.fetch = realFetch
  await unregisterDom()
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
})

async function mount({
  target,
  fill,
  embedded = false,
}: {
  target: ChangedFile
  fill: boolean
  embedded?: boolean
}): Promise<HTMLDivElement> {
  const host = document.createElement('div')
  const root = createRoot(host)
  roots.add(root)
  await act(async () =>
    root.render(
      <DiffBody
        sessionId="ses-1"
        checkoutId="co-1"
        file={target}
        fill={fill}
        embedded={embedded}
      />,
    ),
  )
  await settle()
  return host
}

describe('DiffBody fill mode', () => {
  it('fills the overlay height instead of capping the diff', async () => {
    const host = await mount({ target: file(), fill: true })
    const root = host.querySelector('[data-diff-body]')
    expect(root?.className).toContain('min-h-0')
    expect(root?.className).toContain('flex-1')

    const scroller = host.querySelector('[data-diff-scroll]')
    expect(scroller?.className).toContain('min-h-0')
    expect(scroller?.className).toContain('flex-1')
    expect(scroller?.className).not.toContain('max-h-96')
  })

  it('turns off scroll anchoring so the virtual window cannot chase its own scroll', async () => {
    const host = await mount({ target: file(), fill: true })
    const scroller = host.querySelector<HTMLElement>('[data-diff-scroll]')
    expect(scroller?.style.overflowAnchor).toBe('none')
  })

  it('keeps the inline height cap when fill is not asked for', async () => {
    const host = await mount({ target: file(), fill: false })
    const scroller = host.querySelector('[data-diff-scroll]')
    expect(scroller?.className).toContain('max-h-96')
    expect(host.querySelector('[data-diff-body]')?.className).not.toContain('flex-1')
  })

  it('keeps the card frame unless embedded is asked for', async () => {
    const card = await mount({ target: file(), fill: true })
    expect(card.querySelector('[data-diff-viewer="card"]')).not.toBeNull()

    const embedded = await mount({ target: file(), fill: true, embedded: true })
    expect(embedded.querySelector('[data-diff-viewer="embedded"]')).not.toBeNull()
    expect(embedded.querySelector('[data-diff-viewer="card"]')).toBeNull()
  })

  it('keeps the deleted and binary states of a change', async () => {
    const deleted = await mount({
      target: file({ status: EChangeFileStatus.Deleted, currentHash: null }),
      fill: true,
    })
    expect(deleted.querySelector('[data-diff-deleted]')?.textContent).toContain('Deleted file')

    const binary = await mount({ target: file({ binary: true, size: 2048 }), fill: true })
    expect(binary.querySelector('[data-diff-binary]')?.textContent).toContain('Binary file')
    expect(binary.querySelector('[data-diff-scroll]')).toBeNull()
  })

  it('shows the rename of a working tree change', async () => {
    const renamed = await mount({
      target: file({ oldPath: 'src/old.ts', path: 'src/new.ts' }),
      fill: true,
    })
    expect(renamed.querySelector('[data-diff-rename]')?.textContent).toContain(
      'src/old.ts → src/new.ts',
    )
  })
})
