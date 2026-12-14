'use client'

import { ESpeechClip, speechPositionMs, speechTicks, speechTotalMs } from '@dltech/atlas-core'
import { SpeechPlayer } from '@dltech/atlas-ui/ai/speech-player'
import { Button } from '@dltech/atlas-ui/components/button'

import { useSpeechPlayer } from './speech-player-provider'

export function SpeechPlayerBar({ title }: { title?: string | undefined }) {
  const scope = useSpeechPlayer()
  const open = scope.state.messageId !== null
  if (!open && scope.notice === null) return null
  const notice = scope.notice
  return (
    <div className="flex flex-col gap-2">
      {notice === null ? null : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          <span>{notice}</span>
          <span className="flex items-center gap-2">
            <a className="text-foreground underline" href="/settings/providers">
              Add a gateway key
            </a>
            <Button variant="ghost" size="xs" onClick={scope.dismissNotice}>
              Dismiss
            </Button>
          </span>
        </div>
      )}
      {open ? (
        <SpeechPlayer
          playing={scope.state.playing}
          loading={
            !scope.state.playing && scope.state.clips[scope.state.index] === ESpeechClip.Loading
          }
          positionMs={speechPositionMs(scope.state)}
          totalMs={speechTotalMs(scope.state)}
          ticks={speechTicks(scope.state)}
          rate={scope.state.rate}
          rates={scope.rates}
          title={title}
          onToggle={scope.toggle}
          onBack={scope.back}
          onForward={scope.forward}
          onSeekFraction={scope.seekFraction}
          onRateChange={scope.setRate}
          onClose={scope.close}
        />
      ) : null}
    </div>
  )
}
