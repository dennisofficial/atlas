import {
  classifierAvailabilityIn,
  classifierFeaturesOf,
  classifierSettingsFrom,
  type Account,
} from '@dltech/atlas-client/settings'
import { router } from 'expo-router'

import { NavRow, Section } from '../settings-parts'
import { useSettings } from '../settings-provider'

export const ClassifierFeaturesSection = ({ accounts }: { accounts: readonly Account[] }) => {
  const settings = useSettings()
  const availability = classifierAvailabilityIn({
    stored: classifierSettingsFrom(settings.values).model,
    accounts,
  })
  const features = classifierFeaturesOf({
    on: availability.on,
    skillsSuggest: settings.values.get('skills.suggest') !== false,
    qualityEnabled: settings.values.get('quality.enabled') === true,
  })
  return (
    <Section title="Features that use it">
      {features.map((feature) => (
        <NavRow
          key={feature.label}
          label={feature.label}
          value={feature.state}
          onPress={() =>
            router.push(feature.linkLabel === 'Skills' ? '/settings/skills' : '/settings/agent')
          }
        />
      ))}
    </Section>
  )
}
