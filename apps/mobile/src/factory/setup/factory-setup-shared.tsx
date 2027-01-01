import {
  type FactorySetupDraft,
  MERGE_POLICY_OPTIONS,
  withRepositoryPolicy,
} from '@dltech/atlas-client/factory'
import {
  CardList,
  CardRow,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { Bot } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { ChoiceRow } from '../../settings/choice-row'
import { FieldRow } from '../../settings/field-row'
import { NoteRow } from '../../settings/note-row'
import { NavRow } from '../../settings/settings-parts'

export const NO_REPOSITORY_NOTE = 'Without a repository the jobs have nothing to maintain.'
export const CONNECT_TO_TURN_ON = 'Connect one to turn the factory on.'

export const FactorySetupShared = ({
  projectId,
  draft,
  turningOn,
  onChange,
}: {
  projectId: string
  draft: FactorySetupDraft
  turningOn: boolean
  onChange: (draft: FactorySetupDraft) => void
}) => {
  const theme = useTheme()
  return (
    <View style={styles.section}>
      <Text
        size={ETextRole.Sm}
        tone={ETextTone.Muted}
        accessibilityRole="header"
        style={styles.title}
      >
        Shared across jobs
      </Text>
      <CardList>
        {draft.repositories.map(({ repo, policy }) => (
          <ChoiceRow
            key={repo}
            label="Merge policy"
            detail={repo}
            value={policy}
            options={MERGE_POLICY_OPTIONS}
            onChange={(next) => onChange(withRepositoryPolicy({ draft, repo, policy: next }))}
          />
        ))}
        {draft.repositories.length > 0 ? null : (
          <NoteRow
            text={turningOn ? `${NO_REPOSITORY_NOTE} ${CONNECT_TO_TURN_ON}` : NO_REPOSITORY_NOTE}
          />
        )}
        {draft.repositories.length > 0 ? null : (
          <NavRow
            label="Connect a repository"
            onPress={() =>
              router.push({
                pathname: '/project-settings/[projectId]/repository-picker',
                params: { projectId },
              })
            }
          />
        )}
        <FieldRow
          label="Open work limit"
          description="Includes work in progress and open PRs."
          placeholder="No limit"
          value={draft.openWorkLimit}
          onChangeText={(openWorkLimit) => onChange({ ...draft, openWorkLimit })}
          keyboardType="number-pad"
          maxLength={3}
        />
        <CardRow>
          <Text size={ETextRole.Base}>Publishes as</Text>
          <View style={styles.publisher}>
            <Icon icon={Bot} color={theme.mutedForeground} size={16} />
            <Text size={ETextRole.Base} tone={ETextTone.Muted}>
              Atlas bot
            </Text>
          </View>
        </CardRow>
      </CardList>
    </View>
  )
}

const styles = StyleSheet.create({
  section: {
    gap: space(2),
  },
  title: {
    paddingHorizontal: space(1),
  },
  publisher: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(2),
  },
})
