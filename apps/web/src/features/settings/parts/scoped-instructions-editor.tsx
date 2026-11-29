'use client'

import { useCallback, useState } from 'react'
import { CheckIcon, CopyIcon } from 'lucide-react'

import { EMarkdownEditorVariant, MarkdownEditor } from '@dltech/atlas-ui/ai/markdown-editor'
import { Button } from '@dltech/atlas-ui/components/button'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { canSaveInstructions, charCountOf } from '@dltech/atlas-client/settings'

import { SettingsPage } from '../settings-layout'
import { useSaveAction } from '../data/personal/use-save-action'
import { useDraft } from '../use-draft'

const COPIED_RESET_MS = 1500

function CharCount({ length, limit }: { length: number; limit: number }) {
  const count = charCountOf({ length, limit })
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

export function ScopedInstructionsEditor({
  content,
  limit,
  ariaLabel,
  save,
  onSaved,
}: {
  content: string
  limit: number
  ariaLabel: string
  save: (content: string) => Promise<void>
  onSaved: () => void
}) {
  const draft = useDraft(content)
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
      work: () => save(draft.value),
      success: 'Instructions saved',
    })
    if (saved) {
      commitDraft()
      onSaved()
    }
  }, [run, save, draft.value, commitDraft, onSaved])

  return (
    <SettingsPage
      actions={
        <>
          <CharCount length={draft.value.length} limit={limit} />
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
                limit,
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
        ariaLabel={ariaLabel}
        maxLength={limit}
        value={draft.value}
        onChange={draft.setValue}
      />
    </SettingsPage>
  )
}
