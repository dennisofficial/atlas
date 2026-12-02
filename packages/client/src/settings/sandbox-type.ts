import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import {
  decodeSettingValue,
  EConfigLayer,
  encodeSettingValue,
  type LayeredSettingLayer,
  type SettingScalar,
} from '@dltech/atlas-wire/web'

import { scopeOfLayer } from './list-source'
import { ownValuesOf } from './sandbox-settings'
import { SANDBOX_PAGE, type ISandboxOwner } from './sandbox-sources'
import { valueSourceOf, type IValueSource, type IValueSourceLayer } from './value-source'

export const SANDBOX_TYPE_SETTING_KEY = 'sandbox.type'

export const SANDBOX_TYPE_TITLE = 'Instance type'
export const SANDBOX_TYPE_DESCRIPTION =
  'Default for new sessions. Performance gives the sandbox dedicated cores and costs 1.6x a VM. A session keeps its type.'

export const sandboxTypeLabelOf = (type: ESandboxType): string =>
  type === ESandboxType.Performance ? 'Performance' : 'VM'

export const sandboxTypeHintOf = (type: ESandboxType): string =>
  type === ESandboxType.Performance
    ? 'Performance: dedicated cores, steady speed, costs 1.6x a VM'
    : 'VM: shared cores'

export const SANDBOX_TYPE_OPTIONS: readonly { value: ESandboxType; label: string }[] = [
  { value: ESandboxType.Vm, label: sandboxTypeLabelOf(ESandboxType.Vm) },
  { value: ESandboxType.Performance, label: sandboxTypeLabelOf(ESandboxType.Performance) },
]

export const toggledSandboxTypeOf = (type: ESandboxType): ESandboxType =>
  type === ESandboxType.Performance ? ESandboxType.Vm : ESandboxType.Performance

export const SANDBOX_TYPE_DEFAULT_LABEL = 'Default'
export const SANDBOX_TYPE_DEFAULT_HINT = 'Project default'

export type SandboxTypeSelection = { chosen?: ESandboxType; chosenFor?: string | null }

export const NO_SANDBOX_TYPE_SELECTION: SandboxTypeSelection = {}

const chosenForProjectOf = ({
  selection,
  projectId,
}: {
  selection: SandboxTypeSelection
  projectId: string | null
}): ESandboxType | undefined => (selection.chosenFor === projectId ? selection.chosen : undefined)

export const sandboxTypeShownOf = ({
  selection,
  projectId,
  resolvedDefault,
}: {
  selection: SandboxTypeSelection
  projectId: string | null
  resolvedDefault: ESandboxType | undefined
}): ESandboxType | undefined => chosenForProjectOf({ selection, projectId }) ?? resolvedDefault

export const sandboxTypeSentOf = ({
  selection,
  projectId,
}: {
  selection: SandboxTypeSelection
  projectId: string | null
}): ESandboxType | undefined => chosenForProjectOf({ selection, projectId })

export const toggledSandboxSelectionOf = ({
  shown,
  projectId,
}: {
  shown: ESandboxType | undefined
  projectId: string | null
}): SandboxTypeSelection => ({
  chosen: toggledSandboxTypeOf(shown ?? DEFAULT_SANDBOX_TYPE),
  chosenFor: projectId,
})

const isSandboxType = (value: unknown): value is ESandboxType =>
  value === ESandboxType.Vm || value === ESandboxType.Performance

const typeOfValue = (value: unknown): ESandboxType =>
  isSandboxType(value) ? value : DEFAULT_SANDBOX_TYPE

const typeOfOwnValue = (value: unknown): ESandboxType | null =>
  isSandboxType(value) ? value : null

const valuesOfLayers = (layers: readonly LayeredSettingLayer[]): ReadonlyMap<string, unknown> => {
  const values = new Map<string, unknown>()
  for (const layer of layers) {
    for (const value of layer.values) values.set(value.key, decodeSettingValue(value.value))
  }
  return values
}

export const sandboxTypeOfLayers = (layers: readonly LayeredSettingLayer[]): ESandboxType =>
  typeOfValue(valuesOfLayers(layers).get(SANDBOX_TYPE_SETTING_KEY))

export const inheritedSandboxTypeOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: EConfigLayer
}): ESandboxType => {
  const ownIndex = layers.findIndex((entry) => entry.layer === own)
  return sandboxTypeOfLayers(ownIndex === -1 ? layers : layers.slice(0, ownIndex))
}

export const ownSandboxTypeOf = (values: ReadonlyMap<string, SettingScalar>): ESandboxType | null =>
  typeOfOwnValue(values.get(SANDBOX_TYPE_SETTING_KEY))

export const sandboxTypeSettingValuesOf = (
  type: ESandboxType | null,
): Record<string, string | null> => ({
  [SANDBOX_TYPE_SETTING_KEY]: type === null ? null : encodeSettingValue(type),
})

const LAYER_RANK: Readonly<Record<EConfigLayer, number>> = {
  [EConfigLayer.BuiltIn]: 0,
  [EConfigLayer.Personal]: 1,
  [EConfigLayer.Group]: 2,
  [EConfigLayer.Project]: 3,
}

const PERSONAL_NAME = 'Personal'

type TTypeAtLayer = {
  layer: EConfigLayer
  name: string
  scope: IValueSourceLayer['scope']
  type: ESandboxType | null
}

const typeAtLayerOf = ({
  layers,
  layer,
}: {
  layers: readonly LayeredSettingLayer[]
  layer: EConfigLayer
}): ESandboxType | null => ownSandboxTypeOf(ownValuesOf({ layers, own: layer }))

const lowerTypesOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: EConfigLayer
}): readonly TTypeAtLayer[] =>
  layers
    .filter((entry) => LAYER_RANK[entry.layer] < LAYER_RANK[own])
    .map((entry) => ({
      layer: entry.layer,
      name: entry.layer === EConfigLayer.Personal ? PERSONAL_NAME : entry.owner.name,
      scope: scopeOfLayer(entry),
      type: typeAtLayerOf({ layers, layer: entry.layer }),
    }))

export type ISandboxTypeSource = {
  ownType: ESandboxType | null
  inherited: ESandboxType
  source: IValueSource
}

export const sandboxTypeSourceOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
}): ISandboxTypeSource => {
  const lower = lowerTypesOf({ layers, own: own.layer })
  const entries: readonly TTypeAtLayer[] = [
    ...lower,
    {
      layer: own.layer,
      name: own.name,
      scope: own.scope,
      type: typeAtLayerOf({ layers, layer: own.layer }),
    },
  ]
  const source = valueSourceOf({
    current: own.layer,
    layers: entries.map((entry) => ({
      layer: entry.layer,
      name: entry.name,
      scope: entry.scope,
      valueLabel: entry.type === null ? null : sandboxTypeLabelOf(entry.type),
    })),
    builtInLabel: sandboxTypeLabelOf(DEFAULT_SANDBOX_TYPE),
    page: SANDBOX_PAGE,
  })
  const inherited =
    [...lower].reverse().find((entry) => entry.type !== null)?.type ?? DEFAULT_SANDBOX_TYPE
  return { ownType: entries[entries.length - 1]?.type ?? null, inherited, source }
}
