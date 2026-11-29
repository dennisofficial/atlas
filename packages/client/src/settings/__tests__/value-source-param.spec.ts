import { describe, expect, it } from 'bun:test'
import { EConfigLayer } from '@dltech/atlas-core'

import { valueSourceParamOf, valueSourceSheetOfParam } from '../value-source-param'
import { EValueSourceState, type IValueSource } from '../value-source'

const source: IValueSource = {
  state: EValueSourceState.Inherited,
  label: 'From Comp AI',
  detail: 'Inherited, not set for atlas',
  valueLabel: '2 vCPU, 4 GB',
  chain: [
    {
      layer: EConfigLayer.Personal,
      name: 'Personal',
      valueLabel: 'not set',
      href: '/settings/sandbox',
      isWinner: false,
      isCurrent: false,
    },
    {
      layer: EConfigLayer.Group,
      name: 'Comp AI',
      valueLabel: '2 vCPU, 4 GB',
      href: '/groups/grp_1/settings/sandbox',
      isWinner: true,
      isCurrent: false,
    },
    {
      layer: EConfigLayer.Project,
      name: 'atlas',
      valueLabel: 'inherits',
      href: null,
      isWinner: false,
      isCurrent: true,
    },
  ],
}

describe('valueSourceSheetOfParam', () => {
  it('round-trips the chain and its title', () => {
    const param = valueSourceParamOf({ title: 'Size', source })
    expect(valueSourceSheetOfParam(param)).toEqual({ title: 'Size', chain: source.chain })
  })

  it('reads a missing, broken or foreign param as no sheet', () => {
    expect(valueSourceSheetOfParam(undefined)).toBeNull()
    expect(valueSourceSheetOfParam('{')).toBeNull()
    expect(valueSourceSheetOfParam('{"title":"Size","chain":[{"layer":"nope"}]}')).toBeNull()
  })
})
