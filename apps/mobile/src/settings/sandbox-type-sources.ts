import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import {
  ownSandboxTypeOf,
  ownValuesOf,
  SANDBOX_PAGE,
  scopeOfLayer,
  sandboxTypeLabelOf,
  type IValueSource,
  type IValueSourceLayer,
  type ISandboxOwner,
  valueSourceOf,
} from '@dltech/atlas-client/settings'
import { EConfigLayer, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

const PERSONAL_NAME = 'Personal'

const LAYER_RANK: Readonly<Record<EConfigLayer, number>> = {
  [EConfigLayer.BuiltIn]: 0,
  [EConfigLayer.Personal]: 1,
  [EConfigLayer.Group]: 2,
  [EConfigLayer.Project]: 3,
}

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

export const sandboxTypeSourceOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: ISandboxOwner
}): { ownType: ESandboxType | null; inherited: ESandboxType; source: IValueSource } => {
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
