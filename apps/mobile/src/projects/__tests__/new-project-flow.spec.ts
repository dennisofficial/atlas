import { describe, expect, test } from 'bun:test'

import {
  branchValueOf,
  defaultBranchLabelOf,
  indexParamOf,
  maskedValueOf,
  newProjectExitOf,
  PROJECTS_ROUTE,
  pasteEnvErrorOf,
  repositoryDetailOf,
  repositoryPickerRouteOf,
  secretEditorRouteOf,
  takenRepositoriesOf,
  unsavedValuesMessageOf,
  withItemAt,
  withoutItemAt,
} from '../new-project-flow'
import { newSessionRouteOf } from '../project-routes'

describe('new project flow', () => {
  test('the repository picker opens for the main or an additional repository', () => {
    expect(repositoryPickerRouteOf()).toBe('/new-project/repository')
    expect(repositoryPickerRouteOf(2)).toEqual({
      pathname: '/new-project/repository',
      params: { mode: 'additional', index: '2' },
    })
  })

  test('the secret editor opens empty or on an existing value', () => {
    expect(secretEditorRouteOf()).toBe('/new-project/secret')
    expect(secretEditorRouteOf(0)).toEqual({
      pathname: '/new-project/secret',
      params: { index: '0' },
    })
  })

  test('an index param is a whole number or nothing', () => {
    expect(indexParamOf('3')).toBe(3)
    expect(indexParamOf(undefined)).toBeNull()
    expect(indexParamOf('-1')).toBeNull()
    expect(indexParamOf('x')).toBeNull()
  })

  test('an item replaces the one at its index, or is appended', () => {
    expect(withItemAt({ items: ['a', 'b'], index: 1, item: 'c' })).toEqual(['a', 'c'])
    expect(withItemAt({ items: ['a'], index: 1, item: 'c' })).toEqual(['a', 'c'])
    expect(withItemAt({ items: ['a'], index: null, item: 'c' })).toEqual(['a', 'c'])
    expect(withoutItemAt({ items: ['a', 'b', 'c'], index: 1 })).toEqual(['a', 'c'])
  })

  test('a picked repository cannot repeat the main or another additional one', () => {
    const draft = { repo: 'acme/app', additionalRepos: ['acme/lib', 'acme/docs'] }
    expect(takenRepositoriesOf({ draft, index: 0 })).toEqual(['acme/app', 'acme/docs'])
    expect(takenRepositoriesOf({ draft, index: 2 })).toEqual(['acme/app', 'acme/lib', 'acme/docs'])
    expect(takenRepositoriesOf({ draft, index: null })).toEqual(['acme/lib', 'acme/docs'])
  })

  test('the branch row names the default branch when none is picked', () => {
    expect(defaultBranchLabelOf('main')).toBe('Default branch (main)')
    expect(defaultBranchLabelOf(null)).toBe('Default branch')
    expect(branchValueOf({ branch: null, defaultBranch: 'main' })).toBe('main (default)')
    expect(branchValueOf({ branch: null, defaultBranch: null })).toBe('Default')
    expect(branchValueOf({ branch: 'dev', defaultBranch: 'main' })).toBe('dev')
  })

  test('the modal closes when it can, and otherwise replaces itself', () => {
    const target = newSessionRouteOf('p1')
    expect(newProjectExitOf({ canGoBack: true, target })).toEqual({ back: true, target })
    expect(newProjectExitOf({ canGoBack: true, target: null })).toEqual({
      back: true,
      target: null,
    })
    expect(newProjectExitOf({ canGoBack: false, target })).toEqual({ back: false, target })
    expect(newProjectExitOf({ canGoBack: false, target: null })).toEqual({
      back: false,
      target: PROJECTS_ROUTE,
    })
  })

  test('a repository row says whether it is private and when it was pushed', () => {
    const now = Date.parse('2026-12-05T12:00:00Z')
    const repos = [
      {
        fullName: 'acme/app',
        isPrivate: true,
        defaultBranch: 'main',
        pushedAt: '2026-12-02T12:00:00Z',
      },
      { fullName: 'acme/lib', isPrivate: false, defaultBranch: 'main', pushedAt: null },
    ]
    expect(repositoryDetailOf({ repos, repository: 'acme/app', now })).toBe(
      'Private, updated 3d ago',
    )
    expect(repositoryDetailOf({ repos, repository: 'ACME/lib', now })).toBe('Not pushed yet')
    expect(repositoryDetailOf({ repos, repository: 'acme/other', now })).toBe('From pasted link')
  })

  test('a secret value is shown as dots', () => {
    expect(maskedValueOf('abc')).toBe('•••')
    expect(maskedValueOf('a-very-long-secret-value')).toBe('••••••••')
  })

  test('a pasted .env with bad lines adds nothing and names the lines', () => {
    expect(pasteEnvErrorOf([])).toBeNull()
    expect(pasteEnvErrorOf([2, 5])).toBe(
      'Fix lines 2, 5: expected NAME=value. No values were added.',
    )
  })

  test('a partial failure names the values that were not saved', () => {
    expect(
      unsavedValuesMessageOf([
        { name: 'A', value: '1' },
        { name: 'B', value: '2' },
      ]),
    ).toBe('Project created. Unsaved values: A, B.')
  })
})
