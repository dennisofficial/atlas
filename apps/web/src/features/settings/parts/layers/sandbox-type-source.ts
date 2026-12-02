'use client'

import { DEFAULT_SANDBOX_TYPE, EConfigLayer } from '@dltech/atlas-core'
import {
  ownSandboxTypeOf,
  ownValuesOf,
  SANDBOX_PAGE,
  sandboxTypeLabelOf,
  scopeOfLayer,
  valueSourceOf,
  type IValueSource,
  type IValueSourceLayer,
} from '@dltech/atlas-client/settings'
import type { LayeredSettingLayer } from '@dltech/atlas-wire/web'

const LAYER_RANK: Readonly<Record<EConfigLayer, number>> = {
  [EConfigLayer.BuiltIn]: 0,
  [EConfigLayer.Personal]: 1,
  [EConfigLayer.Group]: 2,
  [EConfigLayer.Project]: 3,
}

const PERSONAL_NAME = 'Personal'

export const sandboxTypeSourceOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: EConfigLayer
}): IValueSource => {
  const chain: IValueSourceLayer[] = layers
    .filter((entry) => LAYER_RANK[entry.layer] <= LAYER_RANK[own])
    .map((entry) => {
      const type = ownSandboxTypeOf(ownValuesOf({ layers, own: entry.layer }))
      return {
        layer: entry.layer,
        name: entry.layer === EConfigLayer.Personal ? PERSONAL_NAME : entry.owner.name,
        scope: scopeOfLayer(entry),
        valueLabel: type === null ? null : sandboxTypeLabelOf(type),
      }
    })
  return valueSourceOf({
    current: own,
    layers: chain,
    builtInLabel: sandboxTypeLabelOf(DEFAULT_SANDBOX_TYPE),
    page: SANDBOX_PAGE,
  })
}
