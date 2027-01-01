'use client'

import { Plus } from 'lucide-react'
import { useId, useState } from 'react'

import { customJobRefusalOf, type FactorySetupDraft } from '@dltech/atlas-client/factory'
import { Button } from '@dltech/atlas-ui/components/button'
import { Field, FieldGroup, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

import { TOUCH_CONTROL_CLASS } from './factory-touch'

type CustomJobText = { name: string; instructions: string }

function CustomJobFields({
  draft,
  onCancel,
  onAdd,
}: {
  draft: FactorySetupDraft
  onCancel: () => void
  onAdd: (job: CustomJobText) => void
}) {
  const nameId = useId()
  const instructionsId = useId()
  const hintId = useId()
  const [name, setName] = useState('')
  const [instructions, setInstructions] = useState('')
  const refusal = customJobRefusalOf({ draft, name, instructions })
  const hint = name.trim() === '' ? null : refusal

  const handleAdd = () => {
    if (refusal === null) onAdd({ name, instructions })
  }

  return (
    <FieldGroup className="gap-3 rounded-lg border p-3">
      <Field>
        <FieldLabel htmlFor={nameId}>Job name</FieldLabel>
        <Input
          id={nameId}
          className={TOUCH_CONTROL_CLASS}
          value={name}
          maxLength={120}
          autoFocus
          aria-describedby={hint === null ? undefined : hintId}
          placeholder="Billing checks"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            handleAdd()
          }}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={instructionsId}>Instructions</FieldLabel>
        <Textarea
          id={instructionsId}
          value={instructions}
          maxLength={20_000}
          placeholder="What should Atlas check on each run?"
          onChange={(event) => setInstructions(event.target.value)}
        />
      </Field>
      {hint === null ? null : (
        <p id={hintId} className="text-xs text-warning">
          {hint}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className="max-md:min-h-11" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="outline"
          className="max-md:min-h-11"
          disabled={refusal !== null}
          onClick={handleAdd}
        >
          Add job
        </Button>
      </div>
    </FieldGroup>
  )
}

export function FactorySetupCustomJob({
  draft,
  open,
  onOpenChange,
  onAdd,
}: {
  draft: FactorySetupDraft
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (job: CustomJobText) => void
}) {
  if (open) {
    return <CustomJobFields draft={draft} onCancel={() => onOpenChange(false)} onAdd={onAdd} />
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="self-start max-md:min-h-11"
      onClick={() => onOpenChange(true)}
    >
      <Plus data-icon="inline-start" />
      Custom job
    </Button>
  )
}
