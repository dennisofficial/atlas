'use client'

import { useEffect, useReducer, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { toast } from 'sonner'

import {
  canSave,
  dataEditorReducer,
  dataSizeLabel,
  draftError,
  EDataEditorAction,
  formatDataValue,
  initialDataEditorState,
  isDirty,
  parseDataDraft,
} from '@dltech/atlas-client/artifacts'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@dltech/atlas-ui/components/alert-dialog'
import { Button } from '@dltech/atlas-ui/components/button'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'
import { Textarea } from '@dltech/atlas-ui/components/textarea'
import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'

import { relativeTime } from '@/features/settings/data/personal/relative-time'
import { LoadFailed } from '@/features/settings/data/shared/query-gate'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { errorMessageOf } from './artifact-format'
import {
  artifactDataValueKeyOf,
  deleteArtifactDataValue,
  fetchArtifactDataValue,
  saveArtifactDataValue,
} from './artifacts-api'

function EditorSkeleton() {
  return (
    <div className="flex flex-col gap-3" role="presentation">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-64 w-full rounded-lg" />
      <Skeleton className="h-7 w-40" />
    </div>
  )
}

function DeleteKeyDialog({
  name,
  busy,
  onDelete,
}: {
  name: string
  busy: boolean
  onDelete: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            aria-label={`Delete the ${name} key`}
          />
        }
      >
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            The key and its value are removed from the store. Every visitor of the artifact stops
            seeing it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={onDelete}>
            Delete key
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function ArtifactDataEditor({
  ref,
  entry,
  onSaved,
  onDeleted,
}: {
  ref: string
  entry: ArtifactDataEntry
  onSaved: () => void
  onDeleted: () => void
}) {
  const query = useCloudQuery({
    key: artifactDataValueKeyOf({ ref, key: entry.key }),
    load: () => fetchArtifactDataValue({ ref, key: entry.key }),
  })
  const [state, dispatch] = useReducer(dataEditorReducer, initialDataEditorState)
  const [deleting, setDeleting] = useState(false)
  const accepted = useRef<string | null>(null)
  const stored = query.state === EQueryState.Ready ? query.data.entry : null
  const formatted = stored === null ? null : formatDataValue(stored.value)

  useEffect(() => {
    if (formatted === null || accepted.current === formatted) return
    if (accepted.current !== null && isDirty(state)) return
    accepted.current = formatted
    dispatch({ type: EDataEditorAction.Loaded, key: entry.key, saved: formatted })
  }, [formatted, state, entry.key])

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) =>
    dispatch({ type: EDataEditorAction.Edited, draft: event.target.value })

  const handleRevert = () => dispatch({ type: EDataEditorAction.Reverted })

  const handleSave = async () => {
    const parsed = parseDataDraft(state.draft)
    if (!parsed.ok) return
    dispatch({ type: EDataEditorAction.SaveStarted })
    try {
      await saveArtifactDataValue({ ref, key: entry.key, value: parsed.value })
      const formatted = formatDataValue(parsed.value)
      dispatch({ type: EDataEditorAction.Edited, draft: formatted })
      dispatch({ type: EDataEditorAction.Saved, saved: formatted })
      toast.success('Saved')
      query.reload()
      onSaved()
    } catch (error) {
      dispatch({
        type: EDataEditorAction.SaveFailed,
        error: errorMessageOf(error, 'Could not save this key'),
      })
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteArtifactDataValue({ ref, key: entry.key })
      toast.success('Key deleted')
      onDeleted()
    } catch (error) {
      toast.error(errorMessageOf(error, 'Could not delete this key'))
      setDeleting(false)
    }
  }

  if (query.state === EQueryState.Failed) {
    return <LoadFailed label="this key" message={query.error.message} onRetry={query.reload} />
  }
  if (query.state === EQueryState.Loading || state.key !== entry.key) return <EditorSkeleton />
  if (stored === null) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        <p>This key is no longer in the store.</p>
        <Button size="sm" variant="outline" onClick={query.reload}>
          Refresh
        </Button>
      </div>
    )
  }

  const error = draftError(state) ?? state.error

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="truncate font-mono text-sm">{entry.key}</span>
        <span className="text-xs text-muted-foreground">{dataSizeLabel(entry.size)}</span>
        <span className="text-xs text-muted-foreground">
          {relativeTime({ from: entry.updatedAt })}
        </span>
      </div>
      <Textarea
        value={state.draft}
        onChange={handleChange}
        aria-label={`JSON value of ${entry.key}`}
        aria-invalid={error === null ? undefined : true}
        spellCheck={false}
        autoComplete="off"
        className="min-h-64 font-mono text-xs leading-relaxed"
      />
      {error === null ? null : <p className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!canSave(state)} onClick={() => void handleSave()}>
          {state.saving ? 'Saving' : 'Save'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!isDirty(state) || state.saving}
          onClick={handleRevert}
        >
          Revert
        </Button>
        <div className="ml-auto">
          <DeleteKeyDialog name={entry.key} busy={deleting} onDelete={() => void handleDelete()} />
        </div>
      </div>
    </div>
  )
}
