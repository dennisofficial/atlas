'use client'

import type { ChangedFile } from '@dltech/atlas-protocol'

import { useCheckoutChoiceOptional } from '../checkouts/checkout-choice-context'

export type LiveChangedFile =
  | { state: 'ready'; file: ChangedFile }
  | { state: 'gone' }
  | { state: 'captured'; file: ChangedFile }

export function useLiveChangedFile(args: {
  checkoutId: string
  file: ChangedFile
}): LiveChangedFile {
  const choice = useCheckoutChoiceOptional()
  if (choice === null || choice.changes.status !== 'ready') {
    return { state: 'captured', file: args.file }
  }
  const checkout = choice.changes.checkouts.find((row) => row.checkoutId === args.checkoutId)
  const file = checkout?.files.find((row) => row.path === args.file.path)
  return file === undefined ? { state: 'gone' } : { state: 'ready', file }
}
