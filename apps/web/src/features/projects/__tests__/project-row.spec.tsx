import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { Project } from '@dltech/atlas-wire/web'

const { ProjectRow } = await import('../project-row')

const projectOf = (overrides: Partial<Project> = {}): Project =>
  ({
    id: 'p1',
    name: 'Acme',
    repo: 'acme/app',
    baseBranch: 'main',
    additionalRepos: [],
    groupId: null,
    description: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    ...overrides,
  }) as Project

let root: Root | null = null
let container: HTMLDivElement | null = null

class LoadedImage {
  complete = true
  naturalWidth = 80
  src = ''
  crossOrigin: string | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Object.defineProperty(window, 'Image', { value: LoadedImage, configurable: true })
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
})

async function mount(project: Project) {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root?.render(<ProjectRow project={project} />))
}

describe('ProjectRow', () => {
  it('offers archived sessions before settings, for every project', async () => {
    await mount(projectOf())

    const archived = document.querySelector<HTMLAnchorElement>(
      'a[aria-label="Acme archived sessions"]',
    )
    const settings = document.querySelector<HTMLAnchorElement>('a[aria-label="Acme settings"]')

    expect(archived?.getAttribute('href')).toBe('/projects/p1/archived')
    expect(settings?.getAttribute('href')).toBe('/projects/p1/settings/overview')
    expect(archived?.compareDocumentPosition(settings as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('links the archive for a project without a repository', async () => {
    await mount(projectOf({ repo: null }))

    expect(
      document
        .querySelector<HTMLAnchorElement>('a[aria-label="Acme archived sessions"]')
        ?.getAttribute('href'),
    ).toBe('/projects/p1/archived')
  })

  it('shows the custom project photo instead of the owner avatar', async () => {
    const photoUrl = 'https://photos.test/acme.webp'
    await mount(projectOf({ photoUrl }))

    expect(document.querySelector('img')?.getAttribute('src')).toBe(photoUrl)
  })

  it('shows the owner avatar without a custom photo', async () => {
    await mount(projectOf({ photoUrl: null }))

    expect(document.querySelector('img')?.getAttribute('src')).toBe(
      'https://github.com/acme.png?size=80',
    )
  })
})
