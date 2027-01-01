import { router } from 'expo-router'
import { CircleHelp } from 'lucide-react-native'

import { NavRow, Section } from '../../settings/settings-parts'
import { DECISIONS_ROUTE } from '../backlog-routes'
import { useDecisions } from './use-decisions'

export const DECISIONS_ROW_LABEL = 'Needs your decision'

export const DecisionsRow = () => {
  const { items } = useDecisions()
  if (items === null || items.length === 0) return null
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
