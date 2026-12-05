'use client'

import { PlugZapIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Spinner } from '@dltech/atlas-ui/components/spinner'

import type { PodWakeState } from '../data/use-pod-wake'

export const POD_WAKING_FALLBACK = 'Waking the pod…'
export const POD_WAKE_REQUEST_FAILED = 'Could not ask Agent37 to start the pod'

export function PodDisconnected(props: {
  tab: string
  state: PodWakeState
  message?: string | undefined
  wakingLine?: string | undefined
  onWake: () => void
}) {
  const handleWake = () => props.onWake()
  const asleep = props.state === 'asleep'
  const waking = props.state === 'waking'
  const failed = props.state === 'failed'
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <PlugZapIcon className="text-muted-foreground" aria-hidden />
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">Disconnected</p>
        <p className="text-xs text-muted-foreground">
          {props.tab} live in the pod, which is asleep
        </p>
      </div>
      {props.state === 'elsewhere' ? (
        <p className="text-xs text-muted-foreground">This pod is held by another instance</p>
      ) : null}
      {waking ? (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner />
          {props.wakingLine ?? POD_WAKING_FALLBACK}
        </span>
      ) : null}
      {failed ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>{POD_WAKE_REQUEST_FAILED}</p>
          {props.message === undefined ? null : <p>{props.message}</p>}
        </div>
      ) : null}
      {asleep || failed ? (
        <Button size="sm" variant="outline" onClick={handleWake}>
          {failed ? 'Try again' : 'Wake pod'}
        </Button>
      ) : null}
    </div>
  )
}
