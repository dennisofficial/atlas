'use client'

import Link from 'next/link'
import { useCallback, useState } from 'react'
import { CheckIcon, CopyIcon } from 'lucide-react'

import { EMarkdownEditorVariant, MarkdownEditor } from '@dltech/atlas-ui/ai/markdown-editor'
import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { GROUP_INSTRUCTION_CHAR_LIMIT } from '@dltech/atlas-wire/web'
import {
  INHERITED_INSTRUCTIONS_DESCRIPTION,
  canSaveInstructions,
  charCountOf,
} from '@dltech/atlas-client/settings'

import { SettingsPage, SettingsSection } from '@/features/settings/settings-layout'
import { fetchInstructions } from '@/features/settings/data/personal/instructions-api'
import { QueryPage } from '@/features/settings/data/personal/query-boundary'
import { useSaveAction } from '@/features/settings/data/personal/use-save-action'
import {
  InstructionsActionsSkeleton,
  InstructionsSkeleton,
} from '@/features/settings/skeletons/library-skeletons'
import { useDraft } from '@/features/settings/use-draft'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'
import { useRouteParam } from '@/lib/route-param'

import {
  fetchGroupInstructions,
  saveGroupInstructions,
  type GroupInstructionsDoc,
} from './data/group-instructions-api'

const COPIED_RESET_MS = 1500

function CharCount({ length }: { length: number }) {
  const count = charCountOf({ length, limit: GROUP_INSTRUCTION_CHAR_LIMIT })
  return (
    <span
      role="status"
      className={cn(
        'font-mono text-xs tabular-nums',
        count.over ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {count.text}
    </span>
  )
}

function InheritedPersonal() {
  const personal = useCloudQuery({ key: 'personal-instructions', load: fetchInstructions })
  if (personal.state !== EQueryState.Ready || personal.data.text.trim() === '') return null
  return (
    <SettingsSection
      title="From personal settings"
      description={INHERITED_INSTRUCTIONS_DESCRIPTION}
      actions={
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/settings/instructions" />}
        >
          Edit
        </Button>
      }
    >
      <CardRow className="max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">
        {personal.data.text}
      </CardRow>
    </SettingsSection>
  )
}

export function GroupInstructionsPage() {
  const groupId = useRouteParam('groupId')
  const query = useCloudQuery({
    key: `group-instructions:${groupId}`,
    load: () => fetchGroupInstructions(groupId),
  })
  return (
    <QueryPage
      query={query}
      title="Instructions"
      actions={<InstructionsActionsSkeleton />}
      skeleton={<InstructionsSkeleton />}
    >
      {(doc) => (
        <>
          <GroupInstructionsEditor groupId={groupId} doc={doc} onSaved={query.reload} />
          <InheritedPersonal />
        </>
      )}
    </QueryPage>
  )
}

function GroupInstructionsEditor({
  groupId,
  doc,
  onSaved,
}: {
  groupId: string
  doc: GroupInstructionsDoc
  onSaved: () => void
}) {
  const draft = useDraft(doc.content)
  const { saving, run } = useSaveAction()
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    void navigator.clipboard?.writeText(draft.value)
    setCopied(true)
    setTimeout(() => setCopied(false), COPIED_RESET_MS)
  }

  const { save: commitDraft } = draft
  const handleSave = useCallback(async () => {
    const saved = await run({
      work: () => saveGroupInstructions({ groupId, content: draft.value }),
      success: 'Instructions saved',
    })
    if (saved) {
      commitDraft()
      onSaved()
    }
  }, [run, groupId, draft.value, commitDraft, onSaved])

  return (
    <SettingsPage
      actions={
        <>
          <CharCount length={draft.value.length} />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copy instructions"
            onClick={handleCopy}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
          {draft.dirty ? (
            <Button variant="ghost" size="sm" onClick={draft.discard}>
              Discard
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={
              !canSaveInstructions({
                dirty: draft.dirty,
                length: draft.value.length,
                limit: GROUP_INSTRUCTION_CHAR_LIMIT,
                saving,
              })
            }
            onClick={() => void handleSave()}
          >
            Save
          </Button>
        </>
      }
    >
      <MarkdownEditor
        variant={EMarkdownEditorVariant.Document}
        ariaLabel="Group ATLAS.md"
        maxLength={GROUP_INSTRUCTION_CHAR_LIMIT}
        value={draft.value}
        onChange={draft.setValue}
      />
    </SettingsPage>
  )
}
