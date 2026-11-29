import {
  DEFAULT_SANDBOX_DISK_GB,
  EConfigLayer,
  podShapeOfSetting,
  type LayeredSettingLayer,
} from '@dltech/atlas-wire/web'

import {
  DEFAULT_SANDBOX_SIZE,
  ownValuesOf,
  sandboxOfValues,
  type ISandboxSize,
} from './sandbox-settings'
import { ESettingsScopeKind, type TSettingsScopeRef } from './scope-navigation'
import { valueSourceOf, type IValueSource, type IValueSourceLayer } from './value-source'

export const SANDBOX_PAGE = 'sandbox'
const PERSONAL_NAME = 'Personal'

export const sizeLabelOf = (size: ISandboxSize): string => {
  const shape = podShapeOfSetting({ vcpus: size.vcpus, memoryGb: size.memoryGb ?? undefined })
  return `${shape.vcpus} vCPU, ${shape.memoryGb} GB`
}

export const diskLabelOf = (diskGb: number): string => `${diskGb} GB`

export type ISandboxOwner = {
  layer: EConfigLayer
  name: string
  scope: TSettingsScopeRef
  size: ISandboxSize | null
  diskGb: number | null
}

export type ISandboxSources = {
  size: IValueSource
  disk: IValueSource
  inheritedSize: ISandboxSize
  inheritedDiskGb: number
}

const LAYER_RANK: Readonly<Record<EConfigLayer, number>> = {
  [EConfigLayer.BuiltIn]: 0,
  [EConfigLayer.Personal]: 1,
  [EConfigLayer.Group]: 2,
  [EConfigLayer.Project]: 3,
}

const scopeOfLayer = (entry: LayeredSettingLayer): TSettingsScopeRef | null => {
  if (entry.layer === EConfigLayer.Personal) return { kind: ESettingsScopeKind.Personal }
  if (entry.layer === EConfigLayer.Group && entry.owner.id !== null) {
    return { kind: ESettingsScopeKind.Group, groupId: entry.owner.id }
  }
  return null
}

const lowerSandboxLayersOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: EConfigLayer
}) =>
  layers
    .filter((entry) => LAYER_RANK[entry.layer] < LAYER_RANK[own])
    .flatMap((entry) => {
      const scope = scopeOfLayer(entry)
      if (scope === null) return []
      const values = sandboxOfValues(ownValuesOf({ layers, own: entry.layer }))
      const name = entry.layer === EConfigLayer.Personal ? PERSONAL_NAME : entry.owner.name
      return [{ layer: entry.layer, name, scope, ...values }]
    })

export const sandboxSourcesOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
}): ISandboxSources => {
  const lower = lowerSandboxLayersOf({ layers, own: own.layer })
  const entries = [...lower, own]
  const sizeLayers: IValueSourceLayer[] = entries.map((entry) => ({
    layer: entry.layer,
    name: entry.name,
    scope: entry.scope,
    valueLabel: entry.size === null ? null : sizeLabelOf(entry.size),
  }))
  const diskLayers: IValueSourceLayer[] = entries.map((entry) => ({
    layer: entry.layer,
    name: entry.name,
    scope: entry.scope,
    valueLabel: entry.diskGb === null ? null : diskLabelOf(entry.diskGb),
  }))
  const inheritedSize = [...lower].reverse().find((entry) => entry.size !== null)?.size
  const inheritedDiskGb = [...lower].reverse().find((entry) => entry.diskGb !== null)?.diskGb
  return {
    size: valueSourceOf({
      current: own.layer,
      layers: sizeLayers,
      builtInLabel: sizeLabelOf(DEFAULT_SANDBOX_SIZE),
      page: SANDBOX_PAGE,
    }),
    disk: valueSourceOf({
      current: own.layer,
      layers: diskLayers,
      builtInLabel: diskLabelOf(DEFAULT_SANDBOX_DISK_GB),
      page: SANDBOX_PAGE,
    }),
    inheritedSize: inheritedSize ?? DEFAULT_SANDBOX_SIZE,
    inheritedDiskGb: inheritedDiskGb ?? DEFAULT_SANDBOX_DISK_GB,
  }
}
