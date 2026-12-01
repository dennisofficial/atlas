import { describe, expect, it } from 'bun:test'

import { sessionViewKeyOf, type PluginViewFold } from '@dltech/atlas-core'
import { crewCoreSlots } from '@dltech/atlas-plugin-crew/core'
import { mcpCoreSlots } from '@dltech/atlas-plugin-mcp/core'
import { servicesCoreSlots } from '@dltech/atlas-plugin-services/core'
import { sessionsCoreSlots } from '@dltech/atlas-plugin-sessions/core'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'

import { sessionViews } from '../registered-plugins'

const apiViews: readonly PluginViewFold[] = [
  ...crewCoreSlots.views,
  ...mcpCoreSlots.views,
  ...servicesCoreSlots.views,
  ...sessionsCoreSlots.views,
  ...shellsCoreSlots.views,
]

const serverViewNames = ['crew', 'mcp', 'plan', 'services', 'shells']

describe('the web plugin views', () => {
  it('folds the same plugin views as apps/api/src/agent/registered-plugins.ts', () => {
    expect(sessionViews.map((view) => view.name).sort()).toEqual(serverViewNames)
  })

  it('gives every plugin view a name the web reads back from the bag', () => {
    const names = sessionViews.map((view) => view.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('computes the session view key that the API computes for the plugin views it composes', () => {
    expect(sessionViewKeyOf({ views: sessionViews })).toBe(sessionViewKeyOf({ views: apiViews }))
  })
})
