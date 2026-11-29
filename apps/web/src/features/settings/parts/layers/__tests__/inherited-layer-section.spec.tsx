import { describe, expect, it } from 'bun:test'
import { EConfigLayer } from '@dltech/atlas-core'
import { renderToStaticMarkup } from 'react-dom/server'

import {
  inheritedTitleOf,
  layersBelowOf,
  overriddenLabelOf,
  overridesLabelOf,
  shadowedBelowOf,
} from '@dltech/atlas-client/settings'
import { InheritedLayers, InheritedRow } from '../inherited-layer-section'

const PERSONAL = { layer: EConfigLayer.Personal, owner: { id: null, name: 'Personal' } }
const GROUP = { layer: EConfigLayer.Group, owner: { id: 'grp-1', name: 'Comp AI' } }
const PROJECT = { layer: EConfigLayer.Project, owner: { id: 'prj-1', name: 'atlas' } }

describe('layer copy', () => {
  it('names each layer by where it is edited', () => {
    expect(inheritedTitleOf(PERSONAL)).toBe('From personal settings')
    expect(inheritedTitleOf(GROUP)).toBe('From Comp AI group')
    expect(inheritedTitleOf(PROJECT)).toBe('From atlas')
  })

  it('labels an override in the wording the lower layer uses', () => {
    expect(overriddenLabelOf(EConfigLayer.Project)).toBe('Overridden by project')
    expect(overriddenLabelOf(EConfigLayer.Group)).toBe('Overridden by group')
    expect(overridesLabelOf(EConfigLayer.Personal)).toBe('Overrides personal')
    expect(overridesLabelOf(EConfigLayer.Project)).toBe('Overrides project')
  })

  it('orders the layers below the requested one', () => {
    expect(layersBelowOf(EConfigLayer.Group)).toEqual([EConfigLayer.BuiltIn, EConfigLayer.Personal])
    expect(layersBelowOf(EConfigLayer.Project)).toEqual([
      EConfigLayer.BuiltIn,
      EConfigLayer.Personal,
      EConfigLayer.Group,
    ])
    expect(layersBelowOf(EConfigLayer.BuiltIn)).toEqual([])
  })

  it('reports the highest lower layer that holds each key', () => {
    const shadowed = shadowedBelowOf({
      current: EConfigLayer.Project,
      keyOf: (item: { name: string }) => item.name,
      layers: [
        { layer: EConfigLayer.Personal, items: [{ name: 'shared' }, { name: 'only-personal' }] },
        { layer: EConfigLayer.Group, items: [{ name: 'shared' }] },
        { layer: EConfigLayer.Project, items: [{ name: 'shared' }, { name: 'own-only' }] },
      ],
    })
    expect(shadowed.get('shared')).toBe(EConfigLayer.Group)
    expect(shadowed.get('only-personal')).toBe(EConfigLayer.Personal)
    expect(shadowed.has('own-only')).toBe(false)
  })
})

describe('InheritedLayers', () => {
  const scope = { kind: 'project', projectId: 'prj-1' } as const

  it('renders one row per inherited item with its source label and no section of its own', () => {
    const html = renderToStaticMarkup(
      <InheritedLayers
        scope={scope}
        page="access"
        layers={[
          { ...PERSONAL, items: [{ name: 'GITHUB_TOKEN' }, { name: 'SHARED' }] },
          { ...GROUP, items: [{ name: 'SHARED' }] },
          { ...PROJECT, items: [] },
        ]}
        keyOf={(item) => item.name}
        renderRow={({ item, source }) => (
          <InheritedRow shadow={null}>
            <span>{item.name}</span>
            <span>{source.label}</span>
          </InheritedRow>
        )}
      />,
    )
    expect(html).toContain('Inherited')
    expect(html).toContain('GITHUB_TOKEN')
    expect(html).toContain('From Personal')
    expect(html).toContain('Overridden by Comp AI')
    expect(html).toContain('From Comp AI')
    expect(html).not.toContain('From personal settings')
  })

  it('renders nothing when every inherited layer is empty', () => {
    const html = renderToStaticMarkup(
      <InheritedLayers
        scope={scope}
        page="skills"
        layers={[
          { ...PERSONAL, items: [] },
          { ...PROJECT, items: [{ name: 'own' }] },
        ]}
        keyOf={(item) => item.name}
        renderRow={() => <InheritedRow shadow={null}>never</InheritedRow>}
      />,
    )
    expect(html).toBe('')
  })

  it('still lists inherited rows when the response has no layer for the current scope', () => {
    const html = renderToStaticMarkup(
      <InheritedLayers
        scope={scope}
        page="skills"
        layers={[{ ...PERSONAL, items: [{ name: 'lint' }] }]}
        keyOf={(item) => item.name}
        renderRow={({ item, source }) => (
          <InheritedRow shadow={null}>
            {item.name}
            {source.label}
          </InheritedRow>
        )}
      />,
    )
    expect(html).toContain('From Personal')
  })
})
