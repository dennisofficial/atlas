import { CONFIG_LAYER_ORDER, EConfigLayer } from '@dltech/atlas-core'

import { ESettingsScopeKind, type TSettingsScopeRef } from './scope-navigation'
import { valueSourceOf, type IValueSource, type IValueSourceLayer } from './value-source'

const PERSONAL_NAME = 'Personal'
const BUILT_IN_NAME = 'Built-in'
const DEFINED_LABEL = 'defined'

export type IListLayer = {
  layer: EConfigLayer
  owner: { id: string | null; name: string }
  hasItem: boolean
}

export const scopeOfLayer = ({
  layer,
  owner,
}: {
  layer: EConfigLayer
  owner: { id: string | null }
}): TSettingsScopeRef | null => {
  if (layer === EConfigLayer.Personal) return { kind: ESettingsScopeKind.Personal }
  if (owner.id === null) return null
  if (layer === EConfigLayer.Group) return { kind: ESettingsScopeKind.Group, groupId: owner.id }
  if (layer === EConfigLayer.Project) {
    return { kind: ESettingsScopeKind.Project, projectId: owner.id }
  }
  return null
}

const nameOfLayer = ({ layer, owner }: Pick<IListLayer, 'layer' | 'owner'>): string => {
  if (layer === EConfigLayer.BuiltIn) return BUILT_IN_NAME
  return layer === EConfigLayer.Personal ? PERSONAL_NAME : owner.name
}

const rankOf = (layer: EConfigLayer): number => CONFIG_LAYER_ORDER.indexOf(layer)

export const listItemSourceOf = ({
  current,
  rowLayer,
  layers,
  page,
}: {
  current: EConfigLayer
  rowLayer: EConfigLayer
  layers: readonly IListLayer[]
  page: string
}): IValueSource => {
  const chainLayers = [...layers]
    .sort((left, right) => rankOf(left.layer) - rankOf(right.layer))
    .flatMap((entry): IValueSourceLayer[] => {
      const scope = scopeOfLayer(entry)
      if (scope === null && entry.layer !== EConfigLayer.BuiltIn) return []
      return [
        {
          layer: entry.layer,
          name: nameOfLayer(entry),
          scope,
          valueLabel: entry.hasItem ? DEFINED_LABEL : null,
        },
      ]
    })
  const base = valueSourceOf({ current, layers: chainLayers, builtInLabel: DEFINED_LABEL, page })
  const winner = base.chain.find((row) => row.isWinner)
  const rowName = base.chain.find((row) => row.layer === rowLayer)?.name ?? PERSONAL_NAME
  const shadowed = winner !== undefined && winner.layer !== rowLayer
  return {
    ...base,
    label: shadowed ? `Overridden by ${winner.name}` : `From ${rowName}`,
    detail: shadowed ? `${winner.name} defines this too` : `Defined in ${rowName}`,
  }
}

export const isListItemShadowed = ({
  source,
  rowLayer,
}: {
  source: IValueSource
  rowLayer: EConfigLayer
}): boolean => {
  const winner = source.chain.find((row) => row.isWinner)
  return winner !== undefined && winner.layer !== rowLayer
}

export const listItemSourceHrefOf = ({
  source,
  rowLayer,
}: {
  source: IValueSource
  rowLayer: EConfigLayer
}): string | null => source.chain.find((row) => row.layer === rowLayer)?.href ?? null
