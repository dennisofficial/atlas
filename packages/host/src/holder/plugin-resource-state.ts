import { EMPTY_RESOURCES_VIEW, RESOURCES_VIEW, type ResourcesViewState } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

export const resourcesOf = (ctx: Pick<PluginPodContext, 'view'>): ResourcesViewState =>
  ctx.view<ResourcesViewState>(RESOURCES_VIEW)

export type SharedResources = () => ResourcesViewState

export const resourcesInBag = (bag: Readonly<Record<string, unknown>>): ResourcesViewState =>
  Object.hasOwn(bag, RESOURCES_VIEW)
    ? (bag[RESOURCES_VIEW] as ResourcesViewState)
    : EMPTY_RESOURCES_VIEW
