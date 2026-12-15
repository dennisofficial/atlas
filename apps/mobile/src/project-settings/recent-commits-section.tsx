import { CardRow, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import type { ProjectCommit } from '@dltech/atlas-wire/web'
import { GitCommitHorizontal } from 'lucide-react-native'
import { Linking, Pressable, StyleSheet, View } from 'react-native'

import { ALL_COMMITS_LABEL, commitMetaOf, commitsStatusOf } from './recent-commits-model'
import type { IRecentCommitsResource } from './use-recent-commits'
import { NoteRow } from '../settings/note-row'
import { ActionRow, Section } from '../settings/settings-parts'

const handleOpenUrl = (url: string) => {
  void Linking.openURL(url).catch(() => undefined)
}

const CommitRow = ({ commit, now }: { commit: ProjectCommit; now: number }) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={commit.subject}
      onPress={() => handleOpenUrl(commit.url)}
    >
      <CardRow>
        <View style={styles.body}>
          <Text size={ETextRole.Base} numberOfLines={2}>
            {commit.subject}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {commitMetaOf({ commit, now })}
          </Text>
        </View>
        <Icon icon={GitCommitHorizontal} color={theme.mutedForeground} size={16} />
      </CardRow>
    </Pressable>
  )
}

export const RecentCommitsSection = ({
  commits,
  url,
  loaded,
  failed,
  now,
  onRetry,
}: Pick<IRecentCommitsResource, 'commits' | 'url' | 'loaded' | 'failed'> & {
  now: number
  onRetry: () => void
}) => {
  const status = commitsStatusOf({ loaded, failed, count: commits.length })
  return (
    <Section title="Recent commits" description="On the base branch of the repository.">
      {status === null ? null : <NoteRow text={status} />}
      {failed ? <ActionRow label="Try again" onPress={onRetry} /> : null}
      {commits.map((commit) => (
        <CommitRow key={commit.sha} commit={commit} now={now} />
      ))}
      {url === null ? null : (
        <ActionRow label={ALL_COMMITS_LABEL} onPress={() => handleOpenUrl(url)} />
      )}
    </Section>
  )
}

const styles = StyleSheet.create({
  body: {
    flexShrink: 1,
    gap: 2,
  },
})
