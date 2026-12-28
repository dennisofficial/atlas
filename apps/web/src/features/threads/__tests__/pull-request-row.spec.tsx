import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { EPullRequestStateWire } from '@dltech/atlas-wire/web'

import type { PullRequestRow } from '@dltech/atlas-session-details'
import { PullRequestRowItem } from '../panel/details/pull-request-row'
import { ROW_SURFACE } from '@/features/sessions/panel/details/rows'

const row = (over: Partial<PullRequestRow> = {}): PullRequestRow => ({
  key: 'o/r#1',
  label: '#1',
  title: undefined,
  url: 'https://github.com/o/r/pull/1',
  branch: 'dennis/fix',
  state: EPullRequestStateWire.Open,
  checks: undefined,
  conflicts: false,
  mergeQueued: false,
  autoMerge: false,
  polled: false,
  via: undefined,
  ...over,
})

const render = (
  over: Partial<PullRequestRow> = {},
  props: Omit<ComponentProps<typeof PullRequestRowItem>, 'row'> = {},
) => renderToStaticMarkup(<PullRequestRowItem row={row(over)} {...props} />)

const bell = <button type="button">Bell</button>

describe('PullRequestRowItem surface', () => {
  it('uses one rounded ghost surface for the title and branch', () => {
    const html = render({}, { bell })
    expect(html).toContain(ROW_SURFACE)
    expect(html).toContain('data-pane-row')
    expect(html).toContain('dennis/fix')
    expect(html).not.toContain('border-b')
  })

  it('swaps the checks for the bell on hover until the pull request is watched', () => {
    const unwatched = render({}, { bell })
    expect(unwatched).toContain('group-hover:hidden')
    expect(unwatched).toContain('group-hover:flex')
    const watched = render({}, { bell, watching: true })
    expect(watched).toContain('Bell')
    expect(watched).not.toContain('group-hover:hidden')
    expect(watched).not.toContain('group-hover:flex')
  })
})

describe('PullRequestRowItem title', () => {
  it('shows the pull request title after its number', () => {
    const html = render({ title: 'Show PR names' })
    expect(html).toContain('>#1</span> Show PR names</a>')
    expect(html).toContain('title="Show PR names"')
  })

  it('shows only the number when the title is unknown', () => {
    expect(render()).toContain('>#1</span></a>')
    expect(render()).not.toContain('title=')
  })
})

describe('PullRequestRowItem branch and teammate', () => {
  it('hides the branch that is checked out', () => {
    expect(render({}, { checkoutBranch: 'main' })).toContain('dennis/fix')
    expect(render({}, { checkoutBranch: 'dennis/fix' })).not.toContain('dennis/fix')
  })

  it('names the teammate even when the branch is hidden', () => {
    const html = render({ via: 'via fix it' }, { checkoutBranch: 'dennis/fix' })
    expect(html).toContain('>via fix it<')
  })
})

describe('PullRequestRowItem state', () => {
  it('colours an open pull request in the merge queue, but not a merged one', () => {
    expect(render()).toContain('text-pr-open')
    expect(render({ mergeQueued: true })).toContain('text-pr-queued')
    const merged = render({ state: EPullRequestStateWire.Merged, mergeQueued: true })
    expect(merged).toContain('text-pr-merged')
    expect(merged).not.toContain('text-pr-queued')
  })

  it('shows the checks tally once', () => {
    const html = render({ checks: { running: 0, passed: 2, failed: 1, expected: 0 } })
    expect(html.split('1 failed')).toHaveLength(2)
  })
})

describe('PullRequestRowItem conflicts', () => {
  it('shows the warning triangle when the pull request has merge conflicts', () => {
    expect(render({ conflicts: true })).toContain('aria-label="Merge conflicts"')
  })

  it('shows no triangle without conflicts', () => {
    expect(render()).not.toContain('Merge conflicts')
  })
})

describe('PullRequestRowItem polled marker', () => {
  it('says polled when the wire reports a poll-backed pull request', () => {
    expect(render({ polled: true })).toContain('>polled<')
  })

  it('says nothing when the wire reports a webhook-backed pull request', () => {
    expect(render()).not.toContain('polled')
  })
})
