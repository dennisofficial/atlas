'use client'

import { useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Input } from '@dltech/atlas-ui/components/input'

import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { PullRequestsSkeleton } from './project-skeletons'
import { runAction } from '@/features/settings/data/shared/run-action'

import { useProjectContext } from './data/project-context'
import {
  prCommentEditorChanges,
  prCommentEditorsOf,
  type PrCommentEditors,
} from './data/pr-comment-editors'
import { useProjectSettings } from './data/use-project-settings'
import { RepoTrackingRows } from './repo-tracking-card'
import { SettingsRow, SettingsSection, UnsavedHint } from '@/features/settings/settings-layout'

const LOGIN_HINT = 'Comma-separated GitHub logins. A bot’s [bot] suffix is optional.'

function CommentEditorsForm({
  saved,
  onSave,
}: {
  saved: PrCommentEditors
  onSave: (draft: PrCommentEditors) => Promise<boolean>
}) {
  const [draft, setDraft] = useState(saved)
  const [saving, setSaving] = useState(false)
  const dirty = draft.muted !== saved.muted || draft.urgent !== saved.urgent
  const handleSave = async () => {
    setSaving(true)
    await onSave(draft)
    setSaving(false)
  }
  return (
    <SettingsSection
      title="Comment edits"
      description="Which authors’ edits to pull request comments reach a conversation subscribed to the pull request, and how quickly."
      footer={
        dirty ? (
          <>
            <UnsavedHint visible />
            <Button variant="ghost" size="sm" onClick={() => setDraft(saved)}>
              Discard
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              Save
            </Button>
          </>
        ) : undefined
      }
    >
      <SettingsRow
        title="Muted comment editors"
        htmlFor="pr-muted-editors"
        description={`Edits to pull request comments by these authors never reach a subscribed thread. Status bots that rewrite one comment on every deploy belong here. ${LOGIN_HINT}`}
      >
        <Input
          id="pr-muted-editors"
          spellCheck={false}
          autoComplete="off"
          className="font-mono text-xs md:text-xs"
          value={draft.muted}
          onChange={(event) => setDraft({ ...draft, muted: event.target.value })}
        />
      </SettingsRow>
      <SettingsRow
        title="Urgent comment editors"
        htmlFor="pr-urgent-editors"
        description={`Edits to pull request comments by these authors wake a subscribed thread at once, instead of arriving with the next batch of routine updates. Use it for review bots that report by editing one comment. ${LOGIN_HINT}`}
      >
        <Input
          id="pr-urgent-editors"
          spellCheck={false}
          autoComplete="off"
          placeholder="No urgent editors"
          className="font-mono text-xs md:text-xs"
          value={draft.urgent}
          onChange={(event) => setDraft({ ...draft, urgent: event.target.value })}
        />
      </SettingsRow>
    </SettingsSection>
  )
}

export function PullRequestsPage() {
  const { projectId, project } = useProjectContext()
  const { query, save } = useProjectSettings(projectId)
  const repos = project.repos ?? []
  return (
    <QueryGate query={query} label="pull request settings" skeleton={<PullRequestsSkeleton />}>
      {(values) => {
        const saved = prCommentEditorsOf(values)
        const handleSave = (draft: PrCommentEditors) =>
          runAction({
            work: () => save(prCommentEditorChanges({ draft })),
            success: 'Pull request settings saved',
          })
        return (
          <>
            {repos.length === 0 ? null : (
              <SettingsSection
                title="Tracking"
                description="How GitHub events for each repository in this project reach Atlas. Atlas reports the transport in force; there is nothing to choose."
              >
                <RepoTrackingRows repos={repos} />
              </SettingsSection>
            )}
            <CommentEditorsForm
              key={`${saved.muted}|${saved.urgent}`}
              saved={saved}
              onSave={handleSave}
            />
          </>
        )
      }}
    </QueryGate>
  )
}
