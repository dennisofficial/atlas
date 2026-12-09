import { timezoneChoicesOf } from '@dltech/atlas-client/settings'
import { router, Stack } from 'expo-router'
import { useState } from 'react'

import { useRoutineForm } from '../../../routines/form/routine-form-provider'
import { PickerRow, PickerSearchField } from '../../../settings/picker-parts'
import { Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'

export default function RoutineTimezoneScreen() {
  const { draft, patch } = useRoutineForm()
  const [query, setQuery] = useState('')
  const selected = draft?.timezone ?? ''
  const zones = timezoneChoicesOf({ query, selected })

  const handleSelect = (timezone: string) => {
    patch({ timezone })
    router.back()
  }

  return (
    <SettingsScroll>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: 'Search time zones',
            onChangeText: (event) => setQuery(event.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
          },
        }}
      />
      <PickerSearchField value={query} placeholder="Search time zones" onChange={setQuery} />
      <Section title="Time zone" description="Runs start at the same wall-clock time here.">
        {zones.map((zone) => (
          <PickerRow
            key={zone}
            label={zone}
            selected={zone === selected}
            onPress={() => handleSelect(zone)}
          />
        ))}
      </Section>
    </SettingsScroll>
  )
}
