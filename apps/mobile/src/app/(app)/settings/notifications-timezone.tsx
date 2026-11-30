import { NOTIFY_TIMEZONE_KEY, timezoneChoicesOf } from '@dltech/atlas-client/settings'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { z } from 'zod'

import { NoteRow } from '../../../settings/note-row'
import { PickerRow, PickerSearchField } from '../../../settings/picker-parts'
import { Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useSettings } from '../../../settings/settings-provider'

export default function NotificationsTimezoneScreen() {
  const settings = useSettings()
  const [query, setQuery] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const current = settings.read({ key: NOTIFY_TIMEZONE_KEY, schema: z.string() })
  const choices = timezoneChoicesOf({ query, selected: current })

  const handleSearch = (event: { nativeEvent: { text: string } }) =>
    setQuery(event.nativeEvent.text)
  const handleCancelSearch = () => setQuery('')

  const handleSelect = (zone: string) => {
    setFailure(null)
    void settings.save({ [NOTIFY_TIMEZONE_KEY]: zone }).then(
      () => router.back(),
      () => setFailure('That time zone could not be saved.'),
    )
  }

  return (
    <SettingsScroll>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placement: 'integratedButton',
            placeholder: 'Search time zones',
            onChangeText: handleSearch,
            onCancelButtonPress: handleCancelSearch,
          },
        }}
      />
      <PickerSearchField value={query} placeholder="Search time zones" onChange={setQuery} />
      {failure === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
          {failure}
        </Text>
      )}
      <Section
        title="Time zone"
        description="Quiet hours are read in this zone, so daylight saving time is honoured."
      >
        {choices.length === 0 ? (
          <NoteRow text="No time zone matches" />
        ) : (
          choices.map((zone) => (
            <PickerRow
              key={zone}
              label={zone}
              mono
              selected={zone === current}
              onPress={() => handleSelect(zone)}
            />
          ))
        )}
      </Section>
    </SettingsScroll>
  )
}
