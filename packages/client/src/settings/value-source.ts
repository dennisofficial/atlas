import { EConfigLayer } from '@dltech/atlas-core'

import { settingsHrefAtScope, type TSettingsScopeRef } from './scope-navigation'

export enum EValueSourceState {
  Inherited = 'inherited',
  Set = 'set',
}

export type IValueSourceLayer = {
  layer: EConfigLayer
  name: string
  scope: TSettingsScopeRef | null
  valueLabel: string | null
}

export type IValueSourceRow = {
  layer: EConfigLayer
  name: string
  valueLabel: string
  href: string | null
  isWinner: boolean
  isCurrent: boolean
}

export type IValueSource = {
  state: EValueSourceState
  label: string
  detail: string
  valueLabel: string
  chain: IValueSourceRow[]
}

const BUILT_IN_NAME = 'Default'
const SET_HERE_LABEL = 'Set here'

const unsetLabelOf = (isCurrent: boolean): string => (isCurrent ? 'inherits' : 'not set')

export const valueSourceOf = ({
  current,
  layers,
  builtInLabel,
  page,
}: {
  current: EConfigLayer
  layers: readonly IValueSourceLayer[]
  builtInLabel: string
  page: string
}): IValueSource => {
  const currentLayer = layers.find((entry) => entry.layer === current)
  if (currentLayer === undefined) throw new Error(`no ${current} layer in the value chain`)
  const below = layers.slice(0, layers.indexOf(currentLayer))
  const lowerWinner = [...below].reverse().find((entry) => entry.valueLabel !== null)
  const state =
    currentLayer.valueLabel === null ? EValueSourceState.Inherited : EValueSourceState.Set
  const winner = state === EValueSourceState.Set ? currentLayer : lowerWinner
  const here = currentLayer.scope === null ? null : { scope: currentLayer.scope, page }
  const rows: IValueSourceRow[] = layers.slice(0, layers.indexOf(currentLayer) + 1).map((entry) => {
    const isCurrent = entry === currentLayer
    return {
      layer: entry.layer,
      name: entry.name,
      valueLabel: entry.valueLabel ?? unsetLabelOf(isCurrent),
      href:
        isCurrent || here === null || entry.scope === null
          ? null
          : settingsHrefAtScope({ from: here, to: entry.scope }),
      isWinner: entry === winner,
      isCurrent,
    }
  })
  const chain =
    winner === undefined
      ? [
          {
            layer: EConfigLayer.BuiltIn,
            name: BUILT_IN_NAME,
            valueLabel: builtInLabel,
            href: null,
            isWinner: true,
            isCurrent: false,
          },
          ...rows,
        ]
      : rows
  if (state === EValueSourceState.Set) {
    return {
      state,
      label: SET_HERE_LABEL,
      detail:
        lowerWinner === undefined
          ? `Overrides the default (${builtInLabel})`
          : `Overrides ${lowerWinner.name} (${lowerWinner.valueLabel})`,
      valueLabel: currentLayer.valueLabel ?? builtInLabel,
      chain,
    }
  }
  return {
    state,
    label: winner === undefined ? BUILT_IN_NAME : `From ${winner.name}`,
    detail: `Inherited, not set for ${currentLayer.name}`,
    valueLabel: winner?.valueLabel ?? builtInLabel,
    chain,
  }
}
