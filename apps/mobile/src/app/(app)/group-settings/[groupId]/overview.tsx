import {
  groupMemberSummaryOf,
  groupMembersOf,
  groupNameProblem,
} from '@dltech/atlas-client/settings'
import type { Project } from '@dltech/atlas-wire/web'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useState } from 'react'

import { useAuth } from '../../../../auth/auth-provider'
import { saveGroup, useGroupsData } from '../../../../groups/use-groups'
import { EResourceState } from '../../../../settings/api-resource-state'
import { NavRow, Section, StatusRows } from '../../../../settings/settings-parts'
import { ESaveState } from '../../../../settings/autosave-run'
import { FieldRow } from '../../../../settings/field-row'
import { SaveFooter } from '../../../../settings/save-footer'
import { SaveStatus } from '../../../../settings/save-status'
import { useAutosave } from '../../../../settings/use-autosave'
import { SettingsScroll } from '../../../../settings/settings-scroll'

const projectSettingsHrefOf = ({ projectId }: { projectId: string }): Href =>
  `/project-settings/${encodeURIComponent(projectId)}/overview`

const GroupNameForm = ({
  groupId,
  name,
  onSaved,
}: {
  groupId: string
  name: string
  onSaved: () => void
}) => {
  const { api } = useAuth()
  const [draft, setDraft] = useState(name)
  const { status, run } = useAutosave()
  const problem = groupNameProblem({ name: draft })
  const dirty = draft.trim() !== name

  const handleSave = () => {
    if (api === undefined || problem !== null) return
    void run(async () => {
      await saveGroup({ api, groupId, name: draft.trim() })
      onSaved()
    })
  }

  return (
    <>
      <Section title="Group" accessory={<SaveStatus status={status} />}>
        <FieldRow label="Name" value={draft} onChangeText={setDraft} autoCapitalize="words" />
        {dirty ? (
          <SaveFooter
            saving={status.state === ESaveState.Saving}
            onSave={handleSave}
            onDiscard={() => setDraft(name)}
          />
        ) : null}
      </Section>
      {problem === null || !dirty ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
          {problem}
        </Text>
      )}
    </>
  )
}

export default function GroupOverviewScreen() {
  const { api } = useAuth()
  const { groupId } = useLocalSearchParams<{ groupId: string }>()
  const { state, data, reload } = useGroupsData({ api })
  const group = data?.groups.find((item) => item.id === groupId)
  const members: Project[] =
    data === null ? [] : groupMembersOf({ projects: data.projects, groupId })
  useFocusEffect(
    useCallback(() => {
      reload()
    }, [reload]),
  )

  const handleAssign = () =>
    router.push(`/settings/group-assign?groupId=${encodeURIComponent(groupId)}`)

  return (
    <SettingsScroll>
      <StatusRows state={state} onRetry={reload} failure="This group could not be loaded." />
      {state === EResourceState.Ready && group === undefined ? (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
          This group no longer exists.
        </Text>
      ) : null}
      {group === undefined ? null : (
        <>
          <GroupNameForm key={group.name} groupId={group.id} name={group.name} onSaved={reload} />
          <Section title="Projects" description={groupMemberSummaryOf(members.length)}>
            {members.map((project) => (
              <NavRow
                key={project.id}
                label={project.name}
                value={project.repo ?? 'No repository'}
                onPress={() => router.push(projectSettingsHrefOf({ projectId: project.id }))}
              />
            ))}
            <NavRow label="Assign projects" onPress={handleAssign} />
          </Section>
        </>
      )}
    </SettingsScroll>
  )
}
