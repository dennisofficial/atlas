import type { CrewRoster, CrewRow } from '@dltech/atlas-plugin-crew/client'
import { CREW_CLOCK_TICK_MS, crewClockRunsOf } from '@dltech/atlas-session-details'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { useNowEvery } from '../primitives/use-now-every'
import { CrewGlyph } from './crew-glyph'
import { activeCrewCountOf, agentHrefOf, crewRowViewOf } from './crew-model'

export const CrewSection = ({
  sessionId,
  rows,
  roster,
}: {
  sessionId: string
  rows: readonly CrewRow[]
  roster: CrewRoster
}) => {
  const now = useNowEvery({ enabled: crewClockRunsOf(rows), tickMs: CREW_CLOCK_TICK_MS })
  if (rows.length === 0) return null
  return (
    <DetailsSection
      title="Sub-agents"
      trailing={
        <View style={styles.count}>
          {roster.running > 0 ? (
            <Text size={ETextRole.Xs}>{`${roster.running} running`}</Text>
          ) : null}
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {roster.total}
          </Text>
        </View>
      }
    >
      <FoldedRows
        rows={rows}
        minVisible={activeCrewCountOf(rows)}
        rowKey={(row) => row.agentId}
        render={(row) => {
          const view = crewRowViewOf({ row, now })
          const handleOpen = () => router.push(agentHrefOf({ agentId: view.agentId, sessionId }))
          return (
            <DetailsRow
              leading={<CrewGlyph glyph={view.glyph} />}
              title={view.title}
              meta={view.meta}
              note={view.failure}
              drillIn
              trailing={
                view.elapsed === null ? undefined : (
                  <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
                    {view.elapsed}
                  </Text>
                )
              }
              onPress={handleOpen}
            />
          )
        }}
      />
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  count: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: space(2),
  },
})
