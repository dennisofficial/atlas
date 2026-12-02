'use client'

import { useRef } from 'react'

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@dltech/atlas-ui/components/alert-dialog'
import { Button } from '@dltech/atlas-ui/components/button'

export const QUIT_TITLE = 'Are you sure you want to close Atlas?'

export function QuitConfirmation(props: {
  open: boolean
  answering: boolean
  onAnswer: (approved: boolean) => void
}) {
  const no = useRef<HTMLButtonElement | null>(null)
  return (
    <AlertDialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onAnswer(false)
      }}
    >
      <AlertDialogContent initialFocus={no}>
        <AlertDialogHeader>
          <AlertDialogTitle>{QUIT_TITLE}</AlertDialogTitle>
          <AlertDialogDescription>
            This closes the Mac app and its browser pages. Your sessions remain available.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            ref={no}
            variant="outline"
            disabled={props.answering}
            onClick={() => props.onAnswer(false)}
          >
            No
          </Button>
          <Button
            variant="destructive"
            disabled={props.answering}
            onClick={() => props.onAnswer(true)}
          >
            Yes
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
