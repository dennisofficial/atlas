import { ALL_ROUTINES, NO_ROUTINE } from '@dltech/atlas-client/backlog'
import { describe, expect, it } from 'bun:test'

import { backlogEmptyOf, EBacklogEmpty, EBacklogScope } from '../backlog-empty-copy'
import { backlogFilterChoicesOf, backlogFilterOf } from '../backlog-filter'
import { backlogHeaderItemsOf } from '../backlog-header-items'
import { backlogItemRouteOf, itemNumberOf, newBacklogItemRouteOf } from '../backlog-routes'

const routines = [{ routineId: 'rt_1', name: 'Nightly sweep' }]

const ignore = () => undefined

describe('the empty states of the backlog', () => {
  const empty = { openCount: 0, closedTotal: 0 }

  it('teaches that the list is shared on the first run', () => {
    const copy = backlogEmptyOf({ ...empty, scope: EBacklogScope.Project })
    expect(copy?.kind).toBe(EBacklogEmpty.FirstRun)
    expect(copy?.body).toContain('Agents and you share this list')
  })

  it('says a filter has no result', () => {
    const copy = backlogEmptyOf({
      ...empty,
      scope: EBacklogScope.Filtered,
      filterName: 'Nightly sweep',
    })
    expect(copy).toMatchObject({
      kind: EBacklogEmpty.Filtered,
      body: 'Nothing open for Nightly sweep.',
    })
  })

  it('says everything is closed rather than new', () => {
    const copy = backlogEmptyOf({ openCount: 0, closedTotal: 3, scope: EBacklogScope.Project })
    expect(copy?.kind).toBe(EBacklogEmpty.AllClosed)
  })

  it('shows none while something is open', () => {
    expect(
      backlogEmptyOf({ openCount: 1, closedTotal: 0, scope: EBacklogScope.Routine }),
    ).toBeNull()
  })
})

describe('the routine filter', () => {
  it('offers no choices for a project without routines', () => {
    expect(backlogFilterChoicesOf([])).toEqual([])
  })

  it('turns a choice into the filter of the request', () => {
    expect(backlogFilterOf({ choice: ALL_ROUTINES, routines }).routineId).toBeUndefined()
    expect(backlogFilterOf({ choice: NO_ROUTINE, routines }).routineId).toBeNull()
    expect(backlogFilterOf({ choice: 'rt_1', routines })).toEqual({
      routineId: 'rt_1',
      name: 'Nightly sweep',
    })
  })
})

describe('the header of the backlog', () => {
  it('has only the add button when there is nothing to choose or reorder', () => {
    const items = backlogHeaderItemsOf({
      choices: [],
      choice: ALL_ROUTINES,
      onChoose: ignore,
      onAdd: ignore,
    })
    expect(items.map((item) => item.type)).toEqual(['button'])
  })

  it('adds a menu for the filter and the order', () => {
    const items = backlogHeaderItemsOf({
      choices: backlogFilterChoicesOf(routines),
      choice: 'rt_1',
      onChoose: ignore,
      onReorder: ignore,
      onAdd: ignore,
    })
    expect(items.map((item) => item.type)).toEqual(['button', 'menu'])
  })
})

describe('the routes of the backlog', () => {
  it('passes the number of an item as text and reads it back', () => {
    expect(backlogItemRouteOf({ projectId: 'p1', number: 7 })).toEqual({
      pathname: '/backlog/[projectId]/[number]',
      params: { projectId: 'p1', number: '7' },
    })
    expect(itemNumberOf('7')).toBe(7)
    expect(itemNumberOf('x')).toBeUndefined()
    expect(itemNumberOf(undefined)).toBeUndefined()
  })

  it('carries the routine into a new item only when one is chosen', () => {
    expect(newBacklogItemRouteOf({ projectId: 'p1', routineId: null })).toEqual({
      pathname: '/backlog-form',
      params: { projectId: 'p1' },
    })
    expect(newBacklogItemRouteOf({ projectId: 'p1', routineId: 'rt_1' })).toEqual({
      pathname: '/backlog-form',
      params: { projectId: 'p1', routineId: 'rt_1' },
    })
  })
})
