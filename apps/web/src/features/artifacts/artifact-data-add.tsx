'use client'

import { useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'

import { parseDataDraft, validDataKey } from '@dltech/atlas-client/artifacts'
import type { JsonValue } from '@dltech/atlas-core'
import { Button } from '@dltech/atlas-ui/components/button'
import { Input } from '@dltech/atlas-ui/components/input'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

const INITIAL_DRAFT = '{}'

export function ArtifactDataAddForm({
  busy,
  onCreate,
  onCancel,
}: {
  busy: boolean
  onCreate: (args: { key: string; value: JsonValue }) => void
  onCancel: () => void
}) {
  const [key, setKey] = useState('')
  const [draft, setDraft] = useState(INITIAL_DRAFT)
  const parsed = parseDataDraft(draft)
  const keyError = key === '' ? null : validDataKey(key)
  const ready = validDataKey(key) === null && parsed.ok && !busy

  const handleKeyChange = (event: ChangeEvent<HTMLInputElement>) => setKey(event.target.value)

  const handleDraftChange = (event: ChangeEvent<HTMLTextAreaElement>) =>
    setDraft(event.target.value)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!ready || !parsed.ok) return
    onCreate({ key, value: parsed.value })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <h2 className="text-sm font-medium">New key</h2>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="artifact-data-key" className="text-xs font-medium text-muted-foreground">
          Key
        </label>
        <Input
          id="artifact-data-key"
          value={key}
          onChange={handleKeyChange}
          placeholder="visits"
          aria-invalid={keyError === null ? undefined : true}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
        {keyError === null ? null : <p className="text-xs text-destructive">{keyError}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="artifact-data-value" className="text-xs font-medium text-muted-foreground">
          Value
        </label>
        <Textarea
          id="artifact-data-value"
          value={draft}
          onChange={handleDraftChange}
          aria-invalid={parsed.ok ? undefined : true}
          spellCheck={false}
          autoComplete="off"
          className="min-h-40 font-mono text-xs leading-relaxed"
        />
        {parsed.ok ? null : <p className="text-xs text-destructive">{parsed.error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!ready}>
          Add
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
