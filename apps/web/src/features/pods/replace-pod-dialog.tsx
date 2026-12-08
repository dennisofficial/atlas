'use client'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@dltech/atlas-ui/components/alert-dialog'

import type { ReplacePodConfirmation } from './use-replace-pod'

export const REPLACE_POD_TITLE = 'Replace this pod?'
export const REPLACE_POD_BODY =
  'Atlas starts a new pod for this session. The conversation and the context folder come back, and the repository is cloned and set up again. Unpushed changes, installed dependencies and running services stay on the old pod. Atlas keeps the old pod and does not delete it.'

export function ReplacePodDialog({ confirmation }: { confirmation: ReplacePodConfirmation }) {
  if (!confirmation.open) return null
  return (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{REPLACE_POD_TITLE}</AlertDialogTitle>
          <AlertDialogDescription>{REPLACE_POD_BODY}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={confirmation.handleCancel}>Keep this pod</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={confirmation.handleConfirm}>
            Replace pod
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
