import { describe, expect, it } from 'bun:test'

import {
  factoryJobFormRouteOf,
  factoryJobRouteOf,
  factoryProjectRouteOf,
  factoryPromptRouteOf,
  factoryRunsRouteOf,
  factorySettingsRouteOf,
} from '../factory-routes'

describe('the routes of the factory', () => {
  const projectId = 'p1'
  const routineId = 'rt_1'

  it('keeps the pages inside the factory tab', () => {
    expect(factoryProjectRouteOf({ projectId })).toEqual({
      pathname: '/factory/[projectId]',
      params: { projectId },
    })
    expect(factoryJobRouteOf({ projectId, routineId })).toEqual({
      pathname: '/factory/[projectId]/job/[routineId]',
      params: { projectId, routineId },
    })
    expect(factoryRunsRouteOf({ projectId })).toEqual({
      pathname: '/factory/[projectId]/runs',
      params: { projectId },
    })
    expect(factoryPromptRouteOf({ projectId, routineId })).toEqual({
      pathname: '/factory/[projectId]/prompt/[routineId]',
      params: { projectId, routineId },
    })
  })

  it('opens the forms as modals over the tabs', () => {
    expect(factorySettingsRouteOf({ projectId })).toEqual({
      pathname: '/factory-settings',
      params: { projectId },
    })
    expect(factoryJobFormRouteOf({ projectId, routineId })).toEqual({
      pathname: '/factory-job-form',
      params: { projectId, routineId },
    })
  })
})
