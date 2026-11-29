'use client'

import { Fragment, type ReactNode } from 'react'

import { EConfigLayer } from '@dltech/atlas-core'
import { Badge } from '@dltech/atlas-ui/components/badge'
import { Card, CardRow } from '@dltech/atlas-ui/components/card'

import {
  listItemSourceOf,
  overriddenLabelOf,
  type IValueSource,
  type LayerRef,
} from '@dltech/atlas-client/settings'

import type { SettingsScope } from '@/features/settings/scope/settings-scope'

export type LayeredGroup<T> = LayerRef & { items: readonly T[] }

const INHERITED_TITLE = 'Inherited'
const INHERITED_DESCRIPTION = 'Inherited unless a higher layer sets the same thing.'

export function OverriddenBadge({ shadow }: { shadow: EConfigLayer }) {
  return <Badge variant="outline">{overriddenLabelOf(shadow)}</Badge>
}

export function InheritedRow({
  shadow,
  children,
}: {
  shadow: EConfigLayer | null
  children: ReactNode
}) {
  return (
    <CardRow
      className={shadow === null ? 'flex-row items-center' : 'flex-row items-center opacity-60'}
    >
      {children}
    </CardRow>
  )
}

export function InheritedLayers<T>({
  layers,
  scope,
  page,
  keyOf,
  renderRow,
}: {
  layers: readonly LayeredGroup<T>[]
  scope: SettingsScope
  page: string
  keyOf: (item: T) => string
  renderRow: (args: LayerRef & { item: T; source: IValueSource }) => ReactNode
}) {
  const current = scope.kind === 'project' ? EConfigLayer.Project : EConfigLayer.Group
  const withOwn = layers.some((entry) => entry.layer === current)
    ? layers
    : [
        ...layers,
        {
          layer: current,
          owner: {
            id: scope.kind === 'project' ? scope.projectId : scope.groupId,
            name: scope.kind,
          },
          items: [],
        },
      ]
  const inherited = withOwn.filter((entry) => entry.layer !== current)
  if (inherited.every((entry) => entry.items.length === 0)) return null
  const hasItem = (entry: LayeredGroup<T>, key: string): boolean =>
    entry.items.some((item) => keyOf(item) === key)
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-sm font-medium">{INHERITED_TITLE}</h2>
        <p className="text-sm text-muted-foreground">{INHERITED_DESCRIPTION}</p>
      </div>
      <Card variant="list">
        {inherited.flatMap((entry) =>
          entry.items.map((item) => {
            const key = keyOf(item)
            const source = listItemSourceOf({
              current,
              rowLayer: entry.layer,
              layers: withOwn.map((other) => ({
                layer: other.layer,
                owner: other.owner,
                hasItem: hasItem(other, key),
              })),
              page,
            })
            return (
              <Fragment key={`${entry.layer}:${key}`}>
                {renderRow({ layer: entry.layer, owner: entry.owner, item, source })}
              </Fragment>
            )
          }),
        )}
      </Card>
    </section>
  )
}
