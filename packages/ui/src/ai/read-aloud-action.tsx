'use client'

import { Loader2Icon, Volume2Icon } from 'lucide-react'

import { Button } from '#components/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '#components/tooltip'

export enum EReadAloudState {
  Idle = 'idle',
  Loading = 'loading',
  Playing = 'playing',
  Paused = 'paused',
}

export type ReadAloudActionProps = {
  state: EReadAloudState
  onToggle: () => void
}

const LABELS: Record<EReadAloudState, string> = {
  [EReadAloudState.Idle]: 'Read aloud',
  [EReadAloudState.Loading]: 'Read aloud',
  [EReadAloudState.Playing]: 'Pause reading',
  [EReadAloudState.Paused]: 'Resume reading',
}

function Bars({ state }: { state: EReadAloudState }) {
  const animating = state === EReadAloudState.Playing ? '' : ' speech-bars-paused'
  return (
    <span aria-hidden className={`speech-bars${animating}`}>
      <i />
      <i />
      <i />
    </span>
  )
}

function Icon({ state }: { state: EReadAloudState }) {
  if (state === EReadAloudState.Idle) return <Volume2Icon />
  if (state === EReadAloudState.Loading) return <Loader2Icon className="animate-spin" />
  return <Bars state={state} />
}

export function ReadAloudAction({ state, onToggle }: ReadAloudActionProps) {
  const label = LABELS[state]
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={state === EReadAloudState.Playing}
            onClick={onToggle}
          />
        }
      >
        <Icon state={state} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
