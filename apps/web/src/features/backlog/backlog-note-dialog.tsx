'use client'

import { useState } from 'react'

import { BACKLOG_NOTE_MAX } from '@dltech/atlas-core'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@dltech/atlas-ui/components/dialog'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

export type BacklogNotePrompt = {
  title: string
  description: string
  label: string
  action: string
  send: (text: string) => Promise<unknown>
}

function NoteForm({ prompt, onClose }: { prompt: BacklogNotePrompt; onClose: () => void }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const note = text.trim()

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (note === '' || pending) return
    setPending(true)
    void prompt.send(note).then(onClose, () => setPending(false))
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <Textarea
        aria-label={prompt.label}
        placeholder={prompt.label}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={BACKLOG_NOTE_MAX}
        className="min-h-24"
        autoFocus
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={note === '' || pending}>
          {prompt.action}
        </Button>
      </div>
    </form>
  )
}

export function BacklogNoteDialog({
  prompt,
  onClose,
}: {
  prompt: BacklogNotePrompt | null
  onClose: () => void
}) {
  const handleOpenChange = (open: boolean) => {
    if (!open) onClose()
  }
  return (
    <Dialog open={prompt !== null} onOpenChange={handleOpenChange}>
      <DialogContent>
        {prompt === null ? null : (
          <>
            <DialogHeader>
              <DialogTitle>{prompt.title}</DialogTitle>
              <DialogDescription>{prompt.description}</DialogDescription>
            </DialogHeader>
            <NoteForm key={prompt.title} prompt={prompt} onClose={onClose} />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
