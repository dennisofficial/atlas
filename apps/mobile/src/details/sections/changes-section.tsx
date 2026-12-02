import { isSessionWorking } from '@dltech/atlas-client/stream'
import type { SessionStatusOutput, SessionViewOutput } from '@dltech/atlas-protocol'
import { EChangeFileStatus } from '@dltech/atlas-protocol'
import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { FileMinus, FilePen, FilePlus, type LucideIcon } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { EDetailsDestination } from '../details-destination'
import { DetailsEmpty } from '../primitives/details-empty'
import { DetailsLoading } from '../primitives/details-loading'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { useOpenDetails } from '../use-open-details'
import { type TChangeFileRow, changesFailureTextOf, changesSectionOf } from './changes-model'
import { EChangesLoad, usePublishLiveChanges, useSessionChanges } from './use-session-changes'

const GLYPH_OF_STATUS: Record<EChangeFileStatus, LucideIcon> = {
  [EChangeFileStatus.Added]: FilePlus,
  [EChangeFileStatus.Modified]: FilePen,
  [EChangeFileStatus.Deleted]: FileMinus,
}

const ICON_SIZE = 14

const LineCounts = ({ added, removed }: { added: number; removed: number }) => {
  const theme = useTheme()
  if (added === 0 && removed === 0) return null
  return (
    <View style={styles.counts}>
      {added > 0 ? (
        <Text size={ETextRole.Xs} style={{ color: theme.diffAddForeground }}>
          {`+${added}`}
        </Text>
      ) : null}
      {removed > 0 ? (
        <Text size={ETextRole.Xs} style={{ color: theme.diffRemoveForeground }}>
          {`−${removed}`}
        </Text>
      ) : null}
    </View>
  )
}

export const ChangesSection = ({
  sessionId,
  viewCheckouts,
  status,
}: {
  sessionId: string
  viewCheckouts: SessionViewOutput['checkouts'] | undefined
  status: SessionStatusOutput | undefined
}) => {
  const openDetails = useOpenDetails()
  const theme = useTheme()
  const state = useSessionChanges({ sessionId, status })
  const checkouts = state.status === EChangesLoad.Ready ? state.checkouts : undefined
  usePublishLiveChanges({ sessionId, checkouts })
  const section =
    checkouts === undefined
      ? undefined
      : changesSectionOf({
          checkouts,
          viewCheckouts,
          live: status !== undefined && isSessionWorking(status),
          now: Date.now(),
        })
  const handleOpen = (args: { checkoutId: string; row: TChangeFileRow }) => {
    openDetails({
      kind: EDetailsDestination.Change,
      sessionId,
      checkoutId: args.checkoutId,
      path: args.row.path,
      title: args.row.title,
    })
  }
  const empty = section === undefined ? false : section.groups.length === 0
  const trailing =
    section === undefined ? undefined : (
      <LineCounts added={section.added} removed={section.removed} />
    )
  return (
    <DetailsSection title="Changes" trailing={trailing}>
      {state.status === EChangesLoad.Loading ? <DetailsLoading text="Loading changes" /> : null}
      {state.status === EChangesLoad.Failed ? (
        <Text
          size={ETextRole.Xs}
          tone={state.unavailable ? ETextTone.Muted : ETextTone.Destructive}
        >
          {changesFailureTextOf(state)}
        </Text>
      ) : null}
      {section === undefined ? null : empty ? (
        <DetailsEmpty text="No changes since the branch point" />
      ) : (
        section.groups.map((group) => (
          <View key={group.checkoutId} style={styles.group}>
            {group.label === undefined ? null : (
              <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
                {group.label}
              </Text>
            )}
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {group.snapshot}
            </Text>
            <FoldedRows
              rows={group.rows}
              rowKey={(row) => row.key}
              render={(row) => (
                <DetailsRow
                  leading={
                    <Icon
                      icon={GLYPH_OF_STATUS[row.status]}
                      color={theme.mutedForeground}
                      size={ICON_SIZE}
                    />
                  }
                  title={row.title}
                  meta={row.meta}
                  drillIn
                  trailing={<LineCounts added={row.added} removed={row.removed} />}
                  onPress={() => handleOpen({ checkoutId: group.checkoutId, row })}
                />
              )}
            />
          </View>
        ))
      )}
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  counts: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1.5),
  },
  group: {
    gap: space(1),
  },
})
