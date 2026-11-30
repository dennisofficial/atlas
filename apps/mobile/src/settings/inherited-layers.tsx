import {
  isListItemShadowed,
  listItemSourceHrefOf,
  listItemSourceOf,
} from '@dltech/atlas-client/settings'
import { CardRow, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ConfigLayerOwner } from '@dltech/atlas-wire/web'
import { EConfigLayer } from '@dltech/atlas-wire/web'
import { router } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { mobileHrefOfWebPath } from './mobile-scope-routes'
import { Section } from './settings-parts'

export type IInheritedGroup<T> = {
  layer: EConfigLayer
  owner: ConfigLayerOwner
  items: readonly T[]
}

const CURRENT_NAME_OF_LAYER = (layer: EConfigLayer): string =>
  layer === EConfigLayer.Project ? 'this project' : 'this group'

const INHERITED_TITLE = 'Inherited'
const INHERITED_DESCRIPTION = 'Inherited unless a higher layer sets the same thing.'
const SHADOWED_OPACITY = 0.6
const LABEL_HIT_SLOP = space(2)

const InheritedRow = ({
  label,
  href,
  shadowed,
  children,
}: {
  label: string
  href: string | null
  shadowed: boolean
  children: ReactNode
}) => {
  const theme = useTheme()
  const target = href === null ? null : mobileHrefOfWebPath(href)
  const handlePress = () => {
    if (target !== null) router.push(target)
  }
  return (
    <CardRow>
      <View style={[styles.body, shadowed ? styles.shadowed : null]}>{children}</View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        disabled={target === null}
        hitSlop={LABEL_HIT_SLOP}
        onPress={handlePress}
        style={styles.label}
      >
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
          {label}
        </Text>
        {target === null ? null : (
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={14} />
        )}
      </Pressable>
    </CardRow>
  )
}

export const InheritedLayers = <T,>({
  layers,
  current,
  currentId,
  page,
  keyOf,
  renderRow,
}: {
  layers: readonly IInheritedGroup<T>[]
  current: EConfigLayer
  currentId: string
  page: string
  keyOf: (item: T) => string
  renderRow: (args: { item: T; entry: IInheritedGroup<T> }) => ReactNode
}) => {
  const withOwn = layers.some((entry) => entry.layer === current)
    ? layers
    : [
        ...layers,
        {
          layer: current,
          owner: { id: currentId, name: CURRENT_NAME_OF_LAYER(current) },
          items: [],
        },
      ]
  const inherited = withOwn.filter((entry) => entry.layer !== current)
  if (inherited.every((entry) => entry.items.length === 0)) return null
  return (
    <Section title={INHERITED_TITLE} description={INHERITED_DESCRIPTION}>
      {inherited.flatMap((entry) =>
        entry.items.map((item) => {
          const key = keyOf(item)
          const source = listItemSourceOf({
            current,
            rowLayer: entry.layer,
            layers: withOwn.map((other) => ({
              layer: other.layer,
              owner: other.owner,
              hasItem: other.items.some((candidate) => keyOf(candidate) === key),
            })),
            page,
          })
          return (
            <InheritedRow
              key={`${entry.layer}:${key}`}
              label={source.label}
              href={listItemSourceHrefOf({ source, rowLayer: entry.layer })}
              shadowed={isListItemShadowed({ source, rowLayer: entry.layer })}
            >
              {renderRow({ item, entry })}
            </InheritedRow>
          )
        }),
      )}
    </Section>
  )
}

const styles = StyleSheet.create({
  body: {
    flexShrink: 1,
    gap: space(0.5),
  },
  shadowed: {
    opacity: SHADOWED_OPACITY,
  },
  label: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(0.5),
    maxWidth: '45%',
  },
})
