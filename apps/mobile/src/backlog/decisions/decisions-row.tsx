import { ETextTone } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { CircleHelp } from 'lucide-react-native'
import { Pressable } from 'react-native'

import { NoteRow } from '../../settings/note-row'
import { NavRow, Section } from '../../settings/settings-parts'
import { DECISIONS_ROUTE } from '../backlog-routes'
import { EDecisionsView } from './decisions-view'
import { useDecisions } from './use-decisions'

export const DECISIONS_ROW_LABEL = 'Needs your decision'
export const DECISIONS_FAILED_LABEL = 'Open questions could not be loaded. Tap to try again.'

export const DecisionsRow = () => {
  const { items, view, reload } = useDecisions()
  if (view === EDecisionsView.Failed) {
    return (
      <Section>
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={reload}>
          <NoteRow text={DECISIONS_FAILED_LABEL} tone={ETextTone.Destructive} />
        </Pressable>
      </Section>
    )
  }
  if (view !== EDecisionsView.List || items === null) return null
  return (
    <Section>
      <NavRow
        label={DECISIONS_ROW_LABEL}
        value={String(items.length)}
        icon={CircleHelp}
        onPress={() => router.push(DECISIONS_ROUTE)}
      />
    </Section>
  )
}
