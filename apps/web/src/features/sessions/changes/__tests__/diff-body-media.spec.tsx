import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { EChangeFileStatus, type ChangedFile } from '@dltech/atlas-protocol'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

const calls: string[] = []
const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => ({ checkouts: [] }),
  fetchChangeContent: async (args: { side: string }) => {
    calls.push(args.side)
    return { url: `https://signed.test/${args.side}`, hash: args.side, size: 4, validUntil: 0 }
  },
}))

const { DiffBody } = await import('../diff-body')

const realFetch = globalThis.fetch
const fetched: string[] = []

const file = (overrides: Partial<ChangedFile> = {}): ChangedFile => ({
  path: 'media/shot.png',
  oldPath: null,
  status: EChangeFileStatus.Modified,
  additions: 0,
  deletions: 0,
  binary: true,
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
  globalThis.fetch = (async (input: string | URL | Request) => {
    fetched.push(String(input))
    return new Response('')
  }) as typeof fetch
})

afterAll(async () => {
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
  globalThis.fetch = realFetch
  await unregisterDom()
})

beforeEach(() => {
  calls.length = 0
  fetched.length = 0
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
})

async function mount(target: ChangedFile): Promise<HTMLDivElement> {
  const host = document.createElement('div')
  const root = createRoot(host)
  roots.add(root)
  await act(async () =>
    root.render(
      <DiffBody sessionId="ses-1" checkoutId="co-1" file={target} fill embedded={false} />,
    ),
  )
  await settle()
  return host
}

describe('DiffBody media previews', () => {
  it('previews an added image from the signed URL of its only side', async () => {
    const host = await mount(
      file({ status: EChangeFileStatus.Added, baseHash: null, currentHash: 'current' }),
    )
    const image = host.querySelector('img')
    if (!(image instanceof HTMLImageElement)) throw new Error('image missing')

    expect(image.getAttribute('src')).toBe('https://signed.test/current')
    expect(image.getAttribute('alt')).toBe('media/shot.png')
    expect(host.querySelector('[data-diff-binary]')).toBeNull()
    expect(host.querySelectorAll('[data-diff-media-side]')).toHaveLength(1)
    expect(host.querySelector('[data-diff-media-size]')?.textContent).toBe('4 B')
    expect(calls).toEqual(['current'])
    expect(fetched).toEqual([])
  })

  it('shows both sides of a modified image, labelled before and after', async () => {
    const host = await mount(file())
    const sides = [...host.querySelectorAll('[data-diff-media-side]')]

    expect(sides.map((side) => side.getAttribute('data-diff-media-side'))).toEqual([
      'before',
      'after',
    ])
    expect(sides[0]?.querySelector('figcaption')?.textContent).toBe('Before')
    expect(sides[0]?.querySelector('img')?.getAttribute('src')).toBe('https://signed.test/base')
    expect(sides[1]?.querySelector('figcaption')?.textContent).toBe('After')
    expect(sides[1]?.querySelector('img')?.getAttribute('src')).toBe('https://signed.test/current')
    expect(host.querySelector('[data-diff-scroll]')).toBeNull()
    expect(fetched).toEqual([])
  })

  it('keeps the before side of a deleted image alone', async () => {
    const host = await mount(
      file({ status: EChangeFileStatus.Deleted, currentHash: null, size: null }),
    )
    const sides = [...host.querySelectorAll('[data-diff-media-side]')]

    expect(sides).toHaveLength(1)
    expect(sides[0]?.querySelector('figcaption')?.textContent).toBe('Before')
    expect(sides[0]?.querySelector('img')?.getAttribute('src')).toBe('https://signed.test/base')
    expect(host.querySelector('[data-diff-deleted]')).not.toBeNull()
    expect(host.querySelector('[data-diff-media-size]')).toBeNull()
  })

  it('previews an SVG as an image instead of diffing its text', async () => {
    const host = await mount(file({ path: 'art/logo.svg', binary: false }))

    expect(host.querySelector('img')).not.toBeNull()
    expect(host.querySelector('[data-diff-scroll]')).toBeNull()
    expect(fetched).toEqual([])
  })

  it('keeps the binary label for a non-media binary file', async () => {
    const host = await mount(file({ path: 'dist/app.zip', size: 2048 }))

    expect(host.querySelector('[data-diff-binary]')?.textContent).toBe('Binary file — 2.0 KB')
    expect(host.querySelector('[data-diff-media]')).toBeNull()
    expect(host.querySelector('img')).toBeNull()
    expect(calls).toEqual([])
  })
})
