import { describe, expect, it } from 'bun:test'
import { renderToString } from 'react-dom/server'

import type { ProjectCommit, ProjectRecentCommits } from '@dltech/atlas-wire/web'

import { CloudApiError } from '@/lib/cloud-api'
import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

import { ProjectHoverCard, ProjectHoverCardBody } from '../project-hover-card'
import { projectOf } from './fixtures'

const NOW = Date.parse('2026-12-15T12:00:00.000Z')

const commitOf = (overrides: Partial<ProjectCommit> & { sha: string }): ProjectCommit => ({
  subject: 'fix(api): reject expired device codes',
  authors: [{ name: 'dltech', avatarUrl: null }],
  committedAt: '2026-12-15T09:00:00.000Z',
  verified: true,
  checks: 'passing',
  url: `https://github.com/compai/comp-v2/commit/${overrides.sha}`,
  ...overrides,
})

const pageOf = (...commits: ProjectCommit[]): ProjectRecentCommits => ({
  commits,
  url: 'https://github.com/compai/comp-v2/commits/main',
})

const ready = (page: ProjectRecentCommits): CloudQuery<ProjectRecentCommits> => ({
  state: EQueryState.Ready,
  data: page,
  error: undefined,
  reload: () => {},
})

const loading = (): CloudQuery<ProjectRecentCommits> => ({
  state: EQueryState.Loading,
  data: undefined,
  error: undefined,
  reload: () => {},
})

const failed = (): CloudQuery<ProjectRecentCommits> => ({
  state: EQueryState.Failed,
  data: undefined,
  error: new CloudApiError({ message: 'bad gateway', status: 502 }),
  reload: () => {},
})

const render = (commits: CloudQuery<ProjectRecentCommits>, project = projectOf('p1')) =>
  renderToString(<ProjectHoverCardBody project={project} commits={commits} now={NOW} />)

describe('ProjectHoverCardBody commits', () => {
  it('lists each commit with its subject linked to GitHub', () => {
    const html = render(ready(pageOf(commitOf({ sha: 'aaa111' }), commitOf({ sha: 'bbb222' }))))
    expect(html).toContain('Recent commits')
    expect(html).toContain('fix(api): reject expired device codes')
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/github.com\/compai\/comp-v2\/commit\/aaa111"[^>]*target="_blank"/,
    )
    expect(html).toContain('https://github.com/compai/comp-v2/commit/bbb222')
  })

  it('shows initials for authors without a github avatar and hides the overflow behind a count', () => {
    const html = render(
      ready(
        pageOf(
          commitOf({
            sha: 'aaa111',
            authors: [
              { name: 'dltech', avatarUrl: null },
              { name: 'Ada King', avatarUrl: null },
              { name: 'Mia Rossi', avatarUrl: null },
            ],
          }),
        ),
      ),
    )
    expect(html).toContain('>DL<')
    expect(html).toContain('>AK<')
    expect(html).toContain('>+<!-- -->1<')
    expect(html).not.toContain('>MR<')
  })

  it('marks a verified commit and its passing checks', () => {
    const html = render(ready(pageOf(commitOf({ sha: 'aaa111' }))))
    expect(html).toContain('Verified')
    expect(html).toContain('aria-label="Checks passing"')
    expect(html).toContain('3h')
  })

  it('shows failing and pending checks, and nothing when checks are unknown', () => {
    const html = render(
      ready(
        pageOf(
          commitOf({ sha: 'aaa111', verified: false, checks: 'failing' }),
          commitOf({ sha: 'bbb222', verified: false, checks: 'pending' }),
          commitOf({ sha: 'ccc333', verified: false, checks: null }),
        ),
      ),
    )
    expect(html).toContain('aria-label="Checks failing"')
    expect(html).toContain('aria-label="Checks pending"')
    expect(html).not.toContain('Verified')
    expect(html.match(/aria-label="Checks /g)?.length).toBe(2)
  })

  it('links every commit of the branch from the footer', () => {
    const html = render(ready(pageOf(commitOf({ sha: 'aaa111' }))))
    expect(html).toMatch(/href="https:\/\/github.com\/compai\/comp-v2\/commits\/main"/)
    expect(html).toContain('View all commits')
  })

  it('omits the footer link when the API has no branch url', () => {
    const html = render(ready({ commits: [commitOf({ sha: 'aaa111' })], url: null }))
    expect(html).not.toContain('View all commits')
  })

  it('says when the repository has no commits', () => {
    expect(render(ready(pageOf()))).toContain('No commits yet.')
  })

  it('skeletons while the commits load', () => {
    const html = render(loading())
    expect(html).toContain('aria-label="Loading recent commits"')
    expect(html).not.toContain('No commits yet.')
  })

  it('offers a retry when the commits fail', () => {
    const html = render(failed())
    expect(html).toContain('Commits unavailable.')
    expect(html).toContain('Retry')
  })
})

describe('ProjectHoverCardBody project details', () => {
  it('keeps the photo, settings, repository and base branch', () => {
    const project = { ...projectOf('p1'), repo: 'compai/comp-v2', baseBranch: 'main' }
    const html = render(ready(pageOf()), project)
    expect(html).toContain('aria-label="Change photo"')
    expect(html).toContain('aria-label="Project settings"')
    expect(html).toContain('compai/comp-v2')
    expect(html).toContain('main')
  })

  it('names missing repository details', () => {
    const html = render(ready(pageOf()), projectOf('p1'))
    expect(html.match(/None/g)?.length).toBe(2)
  })

  it('links the archived sessions of the project', () => {
    const html = render(ready(pageOf()), projectOf('p 1'))
    expect(html).toMatch(/href="\/projects\/p%201\/archived"[^>]*>.*Archived sessions</)
  })
})

describe('ProjectHoverCard', () => {
  it('fetches nothing until the card opens', () => {
    const html = renderToString(
      <ProjectHoverCard project={projectOf('p1')}>
        <span>project</span>
      </ProjectHoverCard>,
    )
    expect(html).toContain('project')
    expect(html).not.toContain('Recent commits')
  })
})
