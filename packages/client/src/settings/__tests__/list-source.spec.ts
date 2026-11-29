import { describe, expect, it } from 'bun:test'
import { EConfigLayer } from '@dltech/atlas-core'

import {
  isListItemShadowed,
  listItemSourceHrefOf,
  listItemSourceOf,
  type IListLayer,
} from '../list-source'

const personal = { id: null, name: 'Personal' }
const group = { id: 'grp_1', name: 'Comp AI' }
const project = { id: 'prj_1', name: 'atlas' }

const layersOf = (has: { personal: boolean; group: boolean; project: boolean }): IListLayer[] => [
  { layer: EConfigLayer.Personal, owner: personal, hasItem: has.personal },
  { layer: EConfigLayer.Group, owner: group, hasItem: has.group },
  { layer: EConfigLayer.Project, owner: project, hasItem: has.project },
]

describe('listItemSourceOf', () => {
  it('labels an item that nothing above overrides with the layer it comes from', () => {
    const source = listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer: EConfigLayer.Group,
      layers: layersOf({ personal: false, group: true, project: false }),
      page: 'skills',
    })
    expect(source.label).toBe('From Comp AI')
    expect(source.chain.map((row) => [row.name, row.valueLabel, row.isWinner])).toEqual([
      ['Personal', 'not set', false],
      ['Comp AI', 'defined', true],
      ['atlas', 'inherits', false],
    ])
  })

  it('labels an item a higher layer defines again as overridden by that layer', () => {
    const source = listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer: EConfigLayer.Personal,
      layers: layersOf({ personal: true, group: true, project: false }),
      page: 'skills',
    })
    expect(source.label).toBe('Overridden by Comp AI')
  })

  it('names the current scope as the winner when it defines the item itself', () => {
    const source = listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer: EConfigLayer.Personal,
      layers: layersOf({ personal: true, group: false, project: true }),
      page: 'mcp',
    })
    expect(source.label).toBe('Overridden by atlas')
    expect(source.chain[0]?.href).toBe('/settings/integrations')
  })

  it('skips a group layer without an owner id', () => {
    const source = listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer: EConfigLayer.Personal,
      layers: [
        { layer: EConfigLayer.Personal, owner: personal, hasItem: true },
        { layer: EConfigLayer.Group, owner: { id: null, name: 'x' }, hasItem: false },
        { layer: EConfigLayer.Project, owner: project, hasItem: false },
      ],
      page: 'skills',
    })
    expect(source.chain.map((row) => row.name)).toEqual(['Personal', 'atlas'])
  })

  it('names a built-in item that nothing above redefines as built-in, without a link', () => {
    const source = listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer: EConfigLayer.BuiltIn,
      layers: [
        { layer: EConfigLayer.BuiltIn, owner: { id: null, name: 'Built-in' }, hasItem: true },
        ...layersOf({ personal: false, group: false, project: false }),
      ],
      page: 'skills',
    })
    expect(source.label).toBe('From Built-in')
    expect(source.chain[0]).toMatchObject({ name: 'Built-in', href: null, isWinner: true })
  })

  it('reports a built-in item a personal item redefines as overridden by personal', () => {
    const source = listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer: EConfigLayer.BuiltIn,
      layers: [
        { layer: EConfigLayer.BuiltIn, owner: { id: null, name: 'Built-in' }, hasItem: true },
        ...layersOf({ personal: true, group: false, project: false }),
      ],
      page: 'skills',
    })
    expect(source.label).toBe('Overridden by Personal')
  })
})

describe('list item source helpers', () => {
  const sourceOf = (rowLayer: EConfigLayer, has: Parameters<typeof layersOf>[0]) =>
    listItemSourceOf({
      current: EConfigLayer.Project,
      rowLayer,
      layers: layersOf(has),
      page: 'skills',
    })

  it('marks a row as shadowed only when another layer wins', () => {
    const has = { personal: true, group: true, project: false }
    expect(
      isListItemShadowed({
        source: sourceOf(EConfigLayer.Personal, has),
        rowLayer: EConfigLayer.Personal,
      }),
    ).toBe(true)
    expect(
      isListItemShadowed({
        source: sourceOf(EConfigLayer.Group, has),
        rowLayer: EConfigLayer.Group,
      }),
    ).toBe(false)
  })

  it('links a row to its own layer page and never to the current scope', () => {
    const source = sourceOf(EConfigLayer.Group, { personal: false, group: true, project: false })
    expect(listItemSourceHrefOf({ source, rowLayer: EConfigLayer.Group })).toBe(
      '/groups/grp_1/settings/skills',
    )
    expect(listItemSourceHrefOf({ source, rowLayer: EConfigLayer.Project })).toBeNull()
  })
})
