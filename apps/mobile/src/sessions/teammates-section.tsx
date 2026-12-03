import { pullRequestDisplayOf } from '@dltech/atlas-plugin-github/core'
import { type PullRequestEntry, pullRequestFactsOf } from '@dltech/atlas-session-details'
import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as WebBrowser from 'expo-web-browser'
import { TriangleAlert } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { DetailsRow } from '../details/primitives/details-row'
import { DetailsSection } from '../details/primitives/details-section'
import { FoldedRows } from '../details/primitives/folded-rows'
import { PullRequestStatusLine } from '../details/sections/pull-request-status-line'
import { GLYPH_ICON, toneColorOf } from './pull-request-chip'
import type { TTeammateRow } from './session-family-model'
import { StatusIcon } from './status-icon'

const TeammatePullRequest = ({ entry }: { entry: PullRequestEntry }) => {
  const theme = useTheme()
  const display = pullRequestDisplayOf(pullRequestFactsOf(entry))
  const handleOpen = () => void WebBrowser.openBrowserAsync(entry.url)
  return (
    <View style={styles.nested}>
      <DetailsRow
        leading={
          <Icon
            icon={GLYPH_ICON[display.glyph]}
            color={toneColorOf({ tone: display.tone, theme })}
            size={14}
          />
        }
        title={`${entry.repo}#${entry.number}`}
        detail={<PullRequestStatusLine entry={entry} />}
        trailing={
          display.conflict ? (
            <Icon icon={TriangleAlert} color={theme.warning} size={12} />
          ) : undefined
        }
        onPress={handleOpen}
      />
    </View>
  )
}

export const TeammatesSection = ({
  rows,
  onOpenSession,
}: {
  rows: readonly TTeammateRow[]
  onOpenSession: (sessionId: string) => void
}) => {
  if (rows.length === 0) return null
  return (
    <DetailsSection
      title="Teammates"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {rows.length}
        </Text>
      }
    >
      <FoldedRows
        rows={rows}
        rowKey={(row) => row.entry.id}
        render={(row) => {
          const handleOpen = () => onOpenSession(row.entry.id)
          return (
            <View>
              <DetailsRow
                leading={<StatusIcon status={row.entry.status} unread={row.entry.unread} />}
                title={row.entry.title}
                meta={row.meta}
                drillIn
                onPress={handleOpen}
              />
              {row.pullRequest === undefined ? null : (
                <TeammatePullRequest entry={row.pullRequest} />
              )}
            </View>
          )
        }}
      />
    </DetailsSection>
  )
}

const styles = StyleSheet.create({
  nested: {
    paddingLeft: space(6.5),
  },
})
