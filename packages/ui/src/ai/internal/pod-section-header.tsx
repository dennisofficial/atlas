'use client'

import { Button } from '#components/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '#components/tooltip'
import { PlayIcon, SquareIcon, FlameIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { EPodState } from '../pod-status'
import { InlineSpinner } from './status-dot'

const STATE_TEXT: Record<EPodState, string> = {
  [EPodState.Starting]: 'Starting…',
  [EPodState.Running]: 'Running',
  [EPodState.Resuming]: 'Starting…',
  [EPodState.Parked]: 'Sleeping',
  [EPodState.Stopped]: 'Stopped',
  [EPodState.Failed]: 'Failed',
}

export const POD_START_FAILED_TITLE = "Agent37 couldn't start this pod"

function wakingOf(state: EPodState): boolean {
  return state === EPodState.Starting || state === EPodState.Resuming
}

function stateTextOf({
  state,
  starting,
  stopping,
  resizing,
  waiting,
}: {
  state: EPodState
  starting: boolean
  stopping: boolean
  resizing: boolean
  waiting: boolean
}): string {
  if (waiting) return 'Waiting for idle…'
  if (resizing) return 'Resizing…'
  if (stopping) return 'Stopping…'
  if (starting) return 'Starting…'
  if (state === EPodState.Failed) return POD_START_FAILED_TITLE
  return STATE_TEXT[state]
}

function powerLabelOf({
  state,
  starting,
  stopping,
  resizing,
  waiting,
}: {
  state: EPodState
  starting: boolean
  stopping: boolean
  resizing: boolean
  waiting: boolean
}): string {
  if (waiting) return 'Waiting to resize pod'
  if (resizing) return 'Resizing pod'
  if (stopping) return 'Stopping pod'
  if (starting) return 'Starting pod'
  if (wakingOf(state)) return 'Starting pod'
  if (state === EPodState.Failed) return 'Retry'
  return state === EPodState.Running ? 'Stop pod' : 'Start pod'
}

export interface PodSectionHeaderProps {
  state: EPodState
  starting?: boolean | undefined
  stopping?: boolean | undefined
  resizing?: boolean | undefined
  waiting?: boolean | undefined
  sandboxTypeLabel?: string | undefined
  sandboxTypePerformance?: boolean | undefined
  sizeControl?: ReactNode
  onStart?: (() => void) | undefined
  onStop?: (() => void) | undefined
}

export function PodSectionHeader({
  state,
  starting = false,
  stopping = false,
  resizing = false,
  waiting = false,
  sandboxTypeLabel,
  sandboxTypePerformance = false,
  sizeControl,
  onStart,
  onStop,
}: PodSectionHeaderProps) {
  const label = powerLabelOf({ state, starting, stopping, resizing, waiting })
  const pending = starting || resizing || waiting || wakingOf(state)
  const busy = stopping || pending
  const running = state === EPodState.Running

  const handlePower = () => {
    if (busy) return
    if (running) onStop?.()
    else onStart?.()
  }

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="flex shrink-0 items-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="outline"
                  size="icon-xs"
                  aria-label={label}
                  disabled={busy}
                  onClick={handlePower}
                />
              }
            >
              {pending || stopping ? (
                <InlineSpinner />
              ) : running ? (
                <SquareIcon aria-hidden />
              ) : (
                <PlayIcon aria-hidden />
              )}
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        </span>
        <span
          className={
            state === EPodState.Failed
              ? 'min-w-0 text-[13px] leading-4'
              : 'truncate text-[13px] leading-4'
          }
        >
          {stateTextOf({ state, starting, stopping, resizing, waiting })}
        </span>
        {sandboxTypeLabel === undefined ? null : (
          <span
            data-slot="pod-sandbox-type"
            className="flex shrink-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground"
          >
            {sandboxTypePerformance ? (
              <FlameIcon aria-hidden className="size-3 text-warning" />
            ) : null}
            {sandboxTypeLabel}
          </span>
        )}
      </span>
      {sizeControl}
    </div>
  )
}
