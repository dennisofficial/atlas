import { describe, expect, it } from 'bun:test'

import { EResourceState } from '../../settings/api-resource-state'
import { backlogEmptyOf, EBacklogEmpty, EBacklogScope } from '../backlog-empty-copy'
import {
  BACKLOG_SEARCH_MAX,
  backlogSearchOf,
  closedCutOffNoteOf,
  openCutOffNoteOf,
  reorderCutOffNoteOf,
} from '../backlog-search'
import { decisionsViewOf, EDecisionsView } from '../decisions/decisions-view'

describe('searching the backlog', () => {
  it('trims the search and keeps it within what the server takes', () => {
    expect(backlogSearchOf('  flaky  ')).toBe('flaky')
    expect(backlogSearchOf('a'.repeat(BACKLOG_SEARCH_MAX + 5))).toHaveLength(BACKLOG_SEARCH_MAX)
  })

  it('has its own words for a search without results', () => {
    const copy = backlogEmptyOf({
      scope: EBacklogScope.Project,
      openCount: 0,
      closedTotal: 0,
      search: 'flaky',
    })
    expect(copy?.kind).toBe(EBacklogEmpty.NoResults)
    expect(copy?.title).toBe('No items match “flaky”')
  })

  it('shows no empty state when only closed items match', () => {
    expect(
      backlogEmptyOf({
        scope: EBacklogScope.Project,
        openCount: 0,
        closedTotal: 2,
        search: 'flaky',
      }),
    ).toBeNull()
  })
})

describe('a list the server cut off', () => {
  it('says nothing when everything is shown', () => {
    expect(openCutOffNoteOf({ shown: 3, total: 3, search: '', searchable: true })).toBeNull()
    expect(closedCutOffNoteOf({ shown: 3, total: 3, search: '', searchable: true })).toBeNull()
    expect(reorderCutOffNoteOf({ hidden: 0, total: 3 })).toBeNull()
  })

  it('points to the search where the screen has one', () => {
    expect(openCutOffNoteOf({ shown: 200, total: 250, search: '', searchable: true })).toBe(
      'Showing 200 of 250 open items. Search to find the others.',
    )
    expect(closedCutOffNoteOf({ shown: 200, total: 480, search: '', searchable: true })).toBe(
      'The 200 most recently closed of 480. Search to find older ones.',
    )
  })

  it('promises no search where there is none', () => {
    expect(openCutOffNoteOf({ shown: 200, total: 250, search: '', searchable: false })).toBe(
      'Showing 200 of 250 open items.',
    )
    expect(closedCutOffNoteOf({ shown: 200, total: 480, search: '', searchable: false })).toBe(
      'The 200 most recently closed of 480.',
    )
  })

  it('asks to narrow a search that still has too many matches', () => {
    expect(closedCutOffNoteOf({ shown: 200, total: 300, search: 'a', searchable: true })).toBe(
      'The 200 most recently closed of 300 matches. Type more to narrow the search.',
    )
  })

  it('says how many open items can be moved', () => {
    expect(reorderCutOffNoteOf({ hidden: 50, total: 250 })).toBe(
      'Only the first 200 of 250 open items can be moved here.',
    )
  })
})

describe('the open questions', () => {
  it('never reads a failed load as no questions', () => {
    const failed = { state: EResourceState.Failed, failed: true }
    expect(decisionsViewOf({ count: null, ...failed })).toBe(EDecisionsView.Failed)
    expect(decisionsViewOf({ count: 0, ...failed })).toBe(EDecisionsView.Failed)
    expect(decisionsViewOf({ count: 0, state: EResourceState.Loading, failed: true })).toBe(
      EDecisionsView.Failed,
    )
  })

  it('says there are none only after a load that worked', () => {
    expect(decisionsViewOf({ count: 0, state: EResourceState.Ready, failed: false })).toBe(
      EDecisionsView.Empty,
    )
  })

  it('keeps showing the questions it has', () => {
    expect(decisionsViewOf({ count: 2, state: EResourceState.Failed, failed: true })).toBe(
      EDecisionsView.List,
    )
  })
})
