import { BACKLOG_STATE_WORD, backlogPullRequestUrlOf } from '@dltech/atlas-client/backlog'
import { pullRequestNameOf } from '@dltech/atlas-core'
import type { BacklogItemView } from '@dltech/atlas-protocol'
import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import * as WebBrowser from 'expo-web-browser'
import { StyleSheet, View } from 'react-native'

import { FactRow } from '../../routines/fact-row'
import { NavRow, Section } from '../../settings/settings-parts'
import { STATE_ICON, stateColorOf } from '../backlog-row-words'
import { basisLineOf, holderLineOf } from './backlog-item-words'

export const ItemFacts = ({ item }: { item: BacklogItemView }) => {
  const theme = useTheme()
  const { pullRequest } = item
  const basis = basisLineOf(item)

  const handleOpenPullRequest = () => {
    if (pullRequest === null) return
    void WebBrowser.openBrowserAsync(backlogPullRequestUrlOf(pullRequest))
  }

  return (
    <Section>
      <FactRow
        label="State"
        trailing={
          <View style={styles.value}>
            <View style={styles.state}>
              <Icon
                icon={STATE_ICON[item.state]}
                color={stateColorOf({ state: item.state, theme })}
                size={16}
              />
              <Text size={ETextRole.Base}>{BACKLOG_STATE_WORD[item.state]}</Text>
            </View>
            {item.reason === null || item.reason === '' ? null : (
              <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.reason}>
                {item.reason}
              </Text>
            )}
          </View>
        }
      />
      {basis === null ? null : <FactRow label="Depends on" value={basis} mono />}
      <FactRow label="Holder" value={holderLineOf(item)} />
      <FactRow label="Routine" value={item.routineName ?? 'None'} />
      {item.area.length === 0 ? null : <FactRow label="Area" value={item.area.join('\n')} mono />}
      {pullRequest === null ? null : (
        <NavRow
          label="Pull request"
          detail={`${pullRequestNameOf(pullRequest)} · ${pullRequest.state}`}
          onPress={handleOpenPullRequest}
        />
      )}
    </Section>
  )
}

const styles = StyleSheet.create({
  value: {
    alignItems: 'flex-end',
    gap: space(0.5),
  },
  reason: {
    textAlign: 'right',
  },
  state: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1.5),
  },
})
