import { prCommentEditorChanges, prCommentEditorsOf } from '@dltech/atlas-client/settings'
import { decodeSettingValue, ERepoTracking, type Project } from '@dltech/atlas-wire/web'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { useAuth } from '../../../../auth/auth-provider'
import { EResourceState } from '../../../../settings/api-resource-state'
import { Section, StatusRows } from '../../../../settings/settings-parts'
import { CardRow } from '@dltech/atlas-ui-native'
import { RowCopy } from '../../../../settings/row-copy'
import { ESaveState } from '../../../../settings/autosave-run'
import { FieldRow } from '../../../../settings/field-row'
import { SaveFooter } from '../../../../settings/save-footer'
import { SaveStatus } from '../../../../settings/save-status'
import { useAutosave } from '../../../../settings/use-autosave'
import { SettingsScroll } from '../../../../settings/settings-scroll'
import { useApiResource } from '../../../../settings/use-api-resource'

const TRACKING_LABELS: Record<ERepoTracking, string> = {
  [ERepoTracking.App]: 'App webhook',
  [ERepoTracking.User]: 'User webhook',
  [ERepoTracking.Polled]: 'Polled, refreshes every 60s while open',
}

const LOGIN_HINT = 'Comma-separated GitHub logins. A bot’s [bot] suffix is optional.'

type IPullRequestData = { project: Project; values: ReadonlyMap<string, unknown> }

const TrackingSection = ({ project }: { project: Project }) => {
  const repos = project.repos ?? []
  if (repos.length === 0) return null
  return (
    <Section title="Tracking">
      {repos.map((binding) => (
        <CardRow key={binding.repo}>
          <RowCopy
            label={
              binding.branch === undefined ? binding.repo : `${binding.repo}, ${binding.branch}`
            }
            detail={TRACKING_LABELS[binding.tracking]}
          />
        </CardRow>
      ))}
    </Section>
  )
}

const CommentEditors = ({
  values,
  onSave,
}: {
  values: ReadonlyMap<string, unknown>
  onSave: (draft: { muted: string; urgent: string }) => Promise<void>
}) => {
  const saved = prCommentEditorsOf(values)
  const [draft, setDraft] = useState(saved)
  const { status, run } = useAutosave()
  const dirty = draft.muted !== saved.muted || draft.urgent !== saved.urgent

  const handleSave = () => void run(() => onSave(draft))
  const handleDiscard = () => setDraft(saved)

  return (
    <Section title="Comment edits" accessory={<SaveStatus status={status} />}>
      <FieldRow
        label="Muted comment editors"
        description={`Edits by these authors never reach a subscribed thread. ${LOGIN_HINT}`}
        value={draft.muted}
        onChangeText={(muted) => setDraft({ ...draft, muted })}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      <FieldRow
        label="Urgent comment editors"
        description={`Edits by these authors wake a subscribed thread at once. ${LOGIN_HINT}`}
        value={draft.urgent}
        onChangeText={(urgent) => setDraft({ ...draft, urgent })}
        placeholder="No urgent editors"
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      {dirty ? (
        <SaveFooter
          saving={status.state === ESaveState.Saving}
          onSave={handleSave}
          onDiscard={handleDiscard}
        />
      ) : null}
    </Section>
  )
}

export default function ProjectPullRequestsScreen() {
  const { api } = useAuth()
  const { projectId } = useLocalSearchParams<{ projectId: string }>()
  const { state, data, reload } = useApiResource({
    load: () =>
      api === undefined
        ? Promise.resolve<IPullRequestData | null>(null)
        : Promise.all([
            api.projects.get.query({ projectId }),
            api.projectResources.listSettings.query({ projectId }),
          ]).then(([project, body]) => ({
            project,
            values: new Map(
              body.settings.map((setting) => [setting.key, decodeSettingValue(setting.value)]),
            ),
          })),
    deps: [api, projectId],
  })

  const handleSave = async (draft: { muted: string; urgent: string }) => {
    if (api === undefined) return
    await api.projectResources.patchSettings.mutate({
      projectId,
      values: prCommentEditorChanges({ draft }),
    })
    reload()
  }

  return (
    <SettingsScroll>
      <StatusRows
        state={state}
        onRetry={reload}
        failure="The pull request settings could not be loaded."
      />
      {state !== EResourceState.Ready || data === null ? null : (
        <>
          <TrackingSection project={data.project} />
          <CommentEditors values={data.values} onSave={handleSave} />
        </>
      )}
    </SettingsScroll>
  )
}
