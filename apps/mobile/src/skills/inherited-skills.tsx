import { skillUsageViewOf } from '@dltech/atlas-client/settings'
import { EFontFamily, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import type { EConfigLayer } from '@dltech/atlas-core'
import type { ESkillUsagePeriod, SkillLayer } from '@dltech/atlas-wire/web'

import { InheritedLayers } from '../settings/inherited-layers'

export const InheritedSkills = ({
  layers,
  ownLayer,
  ownId,
  period,
}: {
  layers: readonly SkillLayer[]
  ownLayer: EConfigLayer
  ownId: string
  period: ESkillUsagePeriod
}) => (
  <InheritedLayers
    layers={layers}
    current={ownLayer}
    currentId={ownId}
    page="skills"
    keyOf={(skill) => skill.name}
    renderRow={({ item }) => {
      const usage = skillUsageViewOf({ skill: item, now: Date.now(), period })
      return (
        <>
          <Text size={ETextRole.Sm} family={EFontFamily.Mono} numberOfLines={1}>
            {item.name}
          </Text>
          {item.description === '' ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
              {item.description}
            </Text>
          )}
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {usage.usageLabel}
          </Text>
          {usage.lastUsedLabel === null ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {usage.lastUsedLabel}
            </Text>
          )}
        </>
      )
    }}
  />
)
