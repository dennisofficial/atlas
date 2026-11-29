import { CheckIcon } from 'lucide-react'

import { ESaveState, type AutosaveStatus } from './use-autosave'

const TEXT_OF_STATE: Record<ESaveState, string | null> = {
  [ESaveState.Idle]: null,
  [ESaveState.Saving]: 'Saving',
  [ESaveState.Saved]: 'Saved',
  [ESaveState.Failed]: null,
}

export function SaveStatus({ status }: { status: AutosaveStatus }) {
  const text = status.state === ESaveState.Failed ? status.message : TEXT_OF_STATE[status.state]
  const failed = status.state === ESaveState.Failed
  return (
    <span
      role="status"
      aria-live="polite"
      className={failed ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
    >
      {text === null ? null : (
        <span className="flex items-center gap-1">
          {status.state === ESaveState.Saved ? <CheckIcon className="size-3" aria-hidden /> : null}
          {text}
        </span>
      )}
    </span>
  )
}
