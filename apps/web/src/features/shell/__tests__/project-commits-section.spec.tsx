import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import type { ProjectCommit, ProjectRecentCommits } from '@dltech/atlas-wire/web'

import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

import { ProjectCommitsSection } from '../project-commits-section'

const NOW = Date.parse('2026-12-15T12:00:00.000Z')
const AVATAR_URL = 'https://avatars.githubusercontent.com/u/34203433?s=64&v=4'

class LoadedImage {
  complete = true
  naturalWidth = 64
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

const commitOf = (authors: ProjectCommit['authors']): ProjectCommit => ({
  sha: 'aaa111',
  subject: 'fix(deps): upgrade axios to 1.20.0',
  authors,
  committedAt: '2026-12-15T09:00:00.000Z',
  verified: true,
  checks: 'passing',
  url: 'https://github.com/trycompai/comp/commit/aaa111',
})

const ready = (commit: ProjectCommit): CloudQuery<ProjectRecentCommits> => ({
  state: EQueryState.Ready,
  data: { commits: [commit], url: null },
  error: undefined,
  reload: () => {},
})

async function mount(commit: ProjectCommit): Promise<HTMLElement> {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(<ProjectCommitsSection query={ready(commit)} now={NOW} />))
  return container
}

describe('ProjectCommitsSection authors', () => {
  it('shows the picture of the github account that made the commit', async () => {
    const container = await mount(commitOf([{ name: 'dennisofficial', avatarUrl: AVATAR_URL }]))

    const image = container.querySelector('img')
    expect(image?.getAttribute('src')).toBe(AVATAR_URL)
    expect(image?.getAttribute('alt')).toBe('dennisofficial')
    expect(container.textContent).not.toContain('DE')
  })

  it('keeps initials for an author with no github account', async () => {
    const container = await mount(commitOf([{ name: 'Ada King', avatarUrl: null }]))

    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('AK')
  })
})
