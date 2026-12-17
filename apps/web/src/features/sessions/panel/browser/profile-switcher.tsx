'use client'

import { useId, useState, type FormEvent } from 'react'
import { CheckIcon, ChevronDownIcon, PencilIcon, PlusIcon, UserRoundIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Field, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@dltech/atlas-ui/components/popover'

import type { ProfileControls } from './profile-types'

enum EProfileEdit {
  Create = 'create',
  Rename = 'rename',
}

export function ProfileSwitcher({ controls }: { controls: ProfileControls }) {
  const { profileId, profiles, scopeName, busy, act } = controls
  const current = profiles.find((profile) => profile.id === profileId)?.name
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<EProfileEdit>()
  const [name, setName] = useState('')
  const fieldId = useId()
  const handleOpen = (next: boolean) => {
    setOpen(next)
    setEdit(undefined)
  }
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!edit || !name.trim() || busy) return
    if (await act({ kind: edit, name: name.trim() })) handleOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="row"
            aria-label={`Browser profile: ${current}`}
            title={`Browser profile for ${scopeName}`}
          />
        }
      >
        <UserRoundIcon data-icon="inline-start" />
        <span className="max-w-24 truncate">{current}</span>
        <ChevronDownIcon data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent align="end">
        <PopoverTitle>Browser profile</PopoverTitle>
        <p className="text-xs text-muted-foreground">
          Switching reloads this session’s tabs with the selected profile’s sign-ins.
        </p>
        {edit ? (
          <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
            <Field>
              <FieldLabel htmlFor={fieldId}>
                {edit === EProfileEdit.Create ? 'New profile name' : 'Rename profile'}
              </FieldLabel>
              <Input
                id={fieldId}
                size="sm"
                maxLength={60}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setEdit(undefined)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                {edit === EProfileEdit.Create ? 'Create and use' : 'Save'}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex max-h-56 flex-col overflow-auto">
              {profiles.map((profile) => (
                <Button
                  key={profile.id}
                  variant="ghost"
                  size="sm"
                  className="justify-start"
                  aria-pressed={profile.id === profileId}
                  disabled={busy}
                  onClick={async () => {
                    if (profile.id === profileId || (await act({ kind: 'select', id: profile.id })))
                      handleOpen(false)
                  }}
                >
                  <span className="truncate">{profile.name}</span>
                  {controls.defaultId === profile.id && (
                    <span
                      title={`Default for ${scopeName}`}
                      className="max-w-1/2 truncate text-xs text-muted-foreground"
                    >
                      Default for {scopeName}
                    </span>
                  )}
                  {profile.id === profileId && <CheckIcon className="ms-auto" />}
                </Button>
              ))}
            </div>
            {controls.defaultId && controls.defaultId !== profileId && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (await act({ kind: 'assign', id: profileId })) handleOpen(false)
                }}
              >
                <span className="truncate">
                  Use {current} for {scopeName}
                </span>
              </Button>
            )}
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setName('')
                  setEdit(EProfileEdit.Create)
                }}
              >
                <PlusIcon data-icon="inline-start" />
                New profile
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setName(current ?? '')
                  setEdit(EProfileEdit.Rename)
                }}
              >
                <PencilIcon data-icon="inline-start" />
                Rename
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
