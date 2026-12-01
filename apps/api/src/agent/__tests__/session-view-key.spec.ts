import { describe, expect, it } from 'bun:test'

import { sessionViewKeyOf, type PluginViewFold } from '@dltech/atlas-core'
import { crewCoreSlots } from '@dltech/atlas-plugin-crew/core'
import { mcpCoreSlots } from '@dltech/atlas-plugin-mcp/core'
import { servicesCoreSlots } from '@dltech/atlas-plugin-services/core'
import { sessionsCoreSlots } from '@dltech/atlas-plugin-sessions/core'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'
import { composedPlugins } from '@dltech/atlas-pods'

import { composedPluginsOf } from '../registered-plugins'

const views = composedPlugins.views

const without = (view: PluginViewFold): readonly PluginViewFold[] =>
  views.filter((each) => each !== view)

describe('the session view key of the composed plugin views', () => {
  it('is the same for the control plane of the jobs and the one of the host', () => {
    const host = composedPluginsOf({} as never)
    expect(sessionViewKeyOf({ views: host.views })).toBe(sessionViewKeyOf({ views }))
  })

  it('is the key of the views the plugin core slots declare, which the web and mobile fold', () => {
    const clientViews: readonly PluginViewFold[] = [
      ...crewCoreSlots.views,
      ...mcpCoreSlots.views,
      ...servicesCoreSlots.views,
      ...sessionsCoreSlots.views,
      ...shellsCoreSlots.views,
    ]
    expect(sessionViewKeyOf({ views: clientViews })).toBe(sessionViewKeyOf({ views }))
  })

  it('computes in well under 100 ms', () => {
    const runs = Array.from({ length: 5 }, () => {
      const begun = performance.now()
      sessionViewKeyOf({ views })
      return performance.now() - begun
    })
    expect(Math.min(...runs)).toBeLessThan(100)
  })

  it.each(views.map((view) => [view.name, view] as const))(
    'moves when the %s view is left out, so the corpus or its probes exercise it',
    (_name, view) => {
      expect(sessionViewKeyOf({ views: without(view) })).not.toBe(sessionViewKeyOf({ views }))
    },
  )
})
