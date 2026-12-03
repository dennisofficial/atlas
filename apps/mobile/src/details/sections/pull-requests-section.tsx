import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { PullRequestEntry, SubscriptionRow } from '@dltech/atlas-session-details'
import { FastForward, TriangleAlert } from 'lucide-react-native'
import * as WebBrowser from 'expo-web-browser'
import { StyleSheet, View } from 'react-native'

import { Checks, GLYPH_ICON, toneColorOf } from '../../sessions/pull-request-chip'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { PullRequestBellButton } from './pull-requests-bell-button'
import { type PullRequestRowView, pullRequestRowViewOf } from './pull-requests-model'
import { PullRequestStatusLine } from './pull-request-status-line'
import { usePullRequestBell } from './use-pull-request-bell'

const PullRequestMarkers = ({
  view,
  detailed,
}: {
  view: PullRequestRowView
  detailed: boolean
}) => {
  const theme = useTheme()
  const { display } = view
  return (
    <>
      {display.autoMerge ? (
        <Icon icon={FastForward} color={theme.mutedForeground} size={12} />
      ) : null}
      {detailed || display.settled ? null : <Checks checks={display.checks} theme={theme} />}
      {display.conflict ? <Icon icon={TriangleAlert} color={theme.warning} size={12} /> : null}
    </>
  )
}

export const PullRequestsSection = ({
  sessionId,
  entries,
  subscriptionRows,
  branch,
  detailed = false,
}: {
  sessionId: string
  entries: readonly PullRequestEntry[]
  subscriptionRows: readonly SubscriptionRow[]
  branch: string | undefined
  detailed?: boolean
}) => {
  const theme = useTheme()
  const bell = usePullRequestBell(sessionId)
  if (entries.length === 0) return null
  const rows = entries.map((entry) => ({
    entry,
    view: pullRequestRowViewOf({ entry, checkoutBranch: branch, subscriptionRows }),
  }))
  return (
    <DetailsSection
      title="Pull requests"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {entries.length}
        </Text>
      }
    >
      <FoldedRows
        rows={rows}
        rowKey={({ view }) => view.key}
        render={({ entry, view }) => {
          const handleOpen = () => void WebBrowser.openBrowserAsync(view.url)
          const handleBell = () => bell.toggle({ key: view.key, command: view.bell })
          return (
            <DetailsRow
              leading={
                <Icon
                  icon={GLYPH_ICON[view.display.glyph]}
                  color={toneColorOf({ tone: view.display.tone, theme })}
                  size={14}
                />
              }
              title={view.title}
              meta={view.meta}
              detail={detailed ? <PullRequestStatusLine entry={entry} /> : undefined}
              trailing={
                <View style={styles.trailing}>
                  <PullRequestMarkers view={view} detailed={detailed} />
                  <PullRequestBellButton
                    label={view.bellLabel}
                    watching={view.watching}
                    busy={bell.busyKeys.has(view.key)}
                    onPress={handleBell}
                  />
                </View>
              }
              onPress={handleOpen}
            />
          )
        }}
      />
      {bell.error === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {bell.error}
        </Text>
      )}
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
})
