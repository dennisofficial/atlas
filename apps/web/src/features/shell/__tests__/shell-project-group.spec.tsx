import { describe, expect, it } from 'bun:test'
import { renderToString } from 'react-dom/server'

import { ERepoTracking } from '@dltech/atlas-core'
import { repoTrackingIndexOf } from '@dltech/atlas-session-details'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { ProjectGroup } from '../shell-project-group'
import { RepoTrackingScope } from '@/features/repo-tracking/repo-tracking-scope'
import { projectOf, sessionOf, threadOf } from './fixtures'

const entry = {
  project: null,
  sessions: [sessionOf(threadOf({ id: 'a' })), sessionOf(threadOf({ id: 'b' }))],
}

const render = (args: { open: boolean; sessions?: typeof entry.sessions; unreadCount?: number }) =>
  renderToString(
    <ProjectGroup
      entry={{ ...entry, sessions: args.sessions ?? entry.sessions }}
      open={args.open}
      onOpenChange={() => {}}
      activeThreadId={null}
      unreadCount={args.unreadCount ?? 0}
    />,
  )

const visibleCountPattern =
  /<span class="[^"]*group-hover\/project:hidden[^"]*">(<span[^>]*>\d+<\/span>)*<span class="font-mono[^"]*">\d+<\/span><\/span>/

describe('ProjectGroup', () => {
  it('uses a quiet small header without a divider', () => {
    const html = render({ open: true, sessions: [] })
    expect(html).toContain('text-xs outline-hidden')
    expect(html).toContain('px-2 text-muted-foreground')
    expect(html).not.toContain('bg-sidebar-border')
    const toggleClass = html.match(
      /<button type="button" aria-expanded="true" class="([^"]*)"/,
    )?.[1]
    expect(toggleClass).toBeDefined()
    expect(toggleClass).not.toContain('font-medium')
  })

  it('starts a new thread without a project from the no-project header', () => {
    const html = render({ open: true, sessions: [] })
    expect(html).toMatch(
      /<a[^>]*aria-label="New thread without a project"[^>]*href="\/threads\/new\?project=none"/,
    )
  })

  it('shows the session count without hover when collapsed', () => {
    expect(render({ open: false })).toMatch(visibleCountPattern)
  })

  it('keeps the count hover-only when expanded', () => {
    expect(render({ open: true, sessions: [] })).not.toMatch(visibleCountPattern)
  })

  it('shows a filled unread pill whether the group is open or not', () => {
    expect(render({ open: true, sessions: [], unreadCount: 2 })).toContain('aria-label="2 unread"')
    expect(render({ open: false, unreadCount: 2 })).toContain('aria-label="2 unread"')
  })

  it('hides the unread pill at zero', () => {
    expect(render({ open: false })).not.toContain('unread')
  })

  it('shows the project photo when it has one', () => {
    const html = renderToString(
      <ProjectGroup
        entry={{
          project: { ...projectOf('p1'), photoUrl: '/v1/project-photos/x.webp' },
          sessions: [],
        }}
        open
        onOpenChange={() => {}}
        activeThreadId={null}
      />,
    )
    expect(html).toContain('data-slot="avatar"')
  })

  it('tints the card of the group that holds the open session', () => {
    const html = renderToString(
      <ProjectGroup entry={entry} open={false} onOpenChange={() => {}} activeThreadId="a" />,
    )
    expect(html).toContain('data-card="selected"')
    expect(html).toContain('bg-sidebar-accent/40')
  })

  it('offers no reorder grip without a reorder binding', () => {
    expect(render({ open: true, sessions: [] })).not.toContain('Reorder')
  })

  const renderedGripHtml = () => {
    const html = renderToString(
      <ProjectGroup
        entry={{ project: projectOf('p1'), sessions: [] }}
        open
        onOpenChange={() => {}}
        activeThreadId={null}
        reorder={{
          cardRef: () => {},
          handleRef: () => {},
          dragging: false,
          suppressHoverCard: false,
        }}
      />,
    )
    const grip = html.indexOf('aria-label="Reorder project-p1"')
    return { html, grip }
  }

  it('keeps the reorder grip on touch screens and stops touch scrolling on it', () => {
    const { html, grip } = renderedGripHtml()
    const gripClass = html.slice(grip).match(/class="([^"]*)"/)?.[1] ?? ''
    expect(gripClass).toContain('touch-none')
    expect(gripClass).not.toContain('pointer-coarse:hidden')
  })

  it('reveals the header actions holding the grip on hover, keyboard focus and touch', () => {
    const { html, grip } = renderedGripHtml()
    const beforeGrip = html.slice(0, grip)
    const actionsClass =
      beforeGrip.slice(beforeGrip.lastIndexOf('<div ')).match(/class="([^"]*)"/)?.[1] ?? ''
    expect(actionsClass).toContain('group-hover/project:flex')
    expect(actionsClass).toContain('group-has-[:focus-visible]/project:flex')
    expect(actionsClass).toContain('pointer-coarse:flex')
  })

  it('links to project settings from the header on touch screens', () => {
    const html = renderToString(
      <ProjectGroup
        entry={{ project: projectOf('p1'), sessions: [] }}
        open
        onOpenChange={() => {}}
        activeThreadId={null}
      />,
    )
    expect(html).toMatch(
      /<span class="hidden pointer-coarse:contents"><a[^>]*href="\/projects\/p1\/settings\/overview"/,
    )
  })

  const renderedWithProjectHtml = () =>
    renderToString(
      <ProjectGroup
        entry={{ project: projectOf('p1'), sessions: [] }}
        open
        onOpenChange={() => {}}
        activeThreadId={null}
      />,
    )

  it('links the archived sessions of the project from the header actions', () => {
    const html = renderedWithProjectHtml()
    expect(html).toMatch(
      /<a[^>]*aria-label="Archived sessions"[^>]*href="\/projects\/p1\/archived"/,
    )
    const anchor = html.indexOf('aria-label="Archived sessions"')
    const newThread = html.indexOf('aria-label="New thread in project-p1"')
    expect(anchor).toBeGreaterThan(-1)
    expect(anchor).toBeLessThan(newThread)
  })

  it('keeps the archived sessions entry reachable by keyboard and touch', () => {
    const html = renderedWithProjectHtml()
    const before = html.slice(0, html.indexOf('aria-label="Archived sessions"'))
    const actionsClass =
      before.slice(before.lastIndexOf('<div ')).match(/class="([^"]*)"/)?.[1] ?? ''
    expect(actionsClass).toContain('group-hover/project:flex')
    expect(actionsClass).toContain('group-has-[:focus-visible]/project:flex')
    expect(actionsClass).toContain('pointer-coarse:flex')
  })

  it('leaves the expand toggle as the only header toggle', () => {
    const html = renderedWithProjectHtml()
    expect(html.match(/aria-label="Collapse project"/g)?.length).toBe(1)
  })

  const renderedPollingNotice = (args: { installUrl?: string }) =>
    renderToString(
      <TestQueryProvider client={createTestQueryClient()}>
        <RepoTrackingScope
          tracking={repoTrackingIndexOf([
            {
              repoFullName: 'dltech/atlas',
              tracking: ERepoTracking.Polled,
              ...(args.installUrl === undefined ? {} : { installUrl: args.installUrl }),
            },
          ])}
        >
          <ProjectGroup
            entry={{ project: { ...projectOf('p1'), repo: 'dltech/atlas' }, sessions: [] }}
            open
            onOpenChange={() => {}}
            activeThreadId={null}
          />
        </RepoTrackingScope>
      </TestQueryProvider>,
    )

  it('shows the polling notice under the header of a polled project', () => {
    const html = renderedPollingNotice({
      installUrl: 'https://github.com/apps/atlas-by-dl/installations/new',
    })
    expect(html).toContain('Polling: up to 5 min for PR updates')
    expect(html).toContain('href="https://github.com/apps/atlas-by-dl/installations/new"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('aria-label="Dismiss the polling notice for dltech/atlas"')
  })

  it('hides the notice once every polled repo is dismissed', () => {
    const html = renderedPollingNotice({})
    expect(html).not.toContain('Polling: up to 5 min for PR updates')
  })
})
