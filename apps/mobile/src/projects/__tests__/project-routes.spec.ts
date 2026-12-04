import { describe, expect, test } from 'bun:test'

import { newSessionRouteOf, projectSettingsRouteOf } from '../project-routes'

describe('project routes', () => {
  test('a project row starts a new session in that project', () => {
    expect(newSessionRouteOf('prj_1')).toEqual({ pathname: '/new', params: { project: 'prj_1' } })
  })

  test('the settings button opens the project settings', () => {
    expect(projectSettingsRouteOf('prj_1')).toEqual({
      pathname: '/project-settings/[projectId]',
      params: { projectId: 'prj_1' },
    })
  })
})
