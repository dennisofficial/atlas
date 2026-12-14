'use client'

import { useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  Loader2Icon,
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
  XIcon,
} from 'lucide-react'

import { Button } from '#components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/dropdown-menu'

export type SpeechPlayerProps = {
  playing: boolean
  loading: boolean
  positionMs: number
  totalMs: number
  ticks: readonly number[]
  rate: number
  rates: readonly number[]
  title?: string
  onToggle: () => void
  onBack: () => void
  onForward: () => void
  onSeekFraction: (fraction: number) => void
  onRateChange: (rate: number) => void
  onClose: () => void
}

const formatTime = (seconds: number): string => {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

const secondsOf = ({ ms, rate }: { ms: number; rate: number }): number =>
  rate <= 0 ? 0 : ms / 1000 / rate

const clamp = (value: number): number => Math.min(1, Math.max(0, value))

function Scrubber({
  fraction,
  ticks,
  onSeekFraction,
}: {
  fraction: number
  ticks: readonly number[]
  onSeekFraction: (fraction: number) => void
}) {
  const dragging = useRef(false)

  const seekAt = (element: HTMLElement, clientX: number) => {
    const bounds = element.getBoundingClientRect()
    if (bounds.width <= 0) return
    onSeekFraction(clamp((clientX - bounds.left) / bounds.width))
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    seekAt(event.currentTarget, event.clientX)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    seekAt(event.currentTarget, event.clientX)
  }

  const handlePointerUp = () => {
    dragging.current = false
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onSeekFraction(clamp(fraction - 0.02))
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      onSeekFraction(clamp(fraction + 0.02))
    }
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      className="speech-player-track"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onKeyDown={handleKeyDown}
    >
      <div className="speech-player-rail">
        <span className="speech-player-fill" style={{ width: `${fraction * 100}%` }} />
        {ticks.map((tick) => (
          <span key={tick} className="speech-player-tick" style={{ left: `${tick * 100}%` }} />
        ))}
      </div>
      <span className="speech-player-thumb" style={{ left: `${fraction * 100}%` }} />
    </div>
  )
}

function PlayButton({ playing, loading, onToggle }: SpeechPlayerProps) {
  return (
    <Button
      size="icon-sm"
      aria-label={playing ? 'Pause' : 'Play'}
      disabled={loading && !playing}
      onClick={onToggle}
    >
      {loading ? <Loader2Icon className="animate-spin" /> : playing ? <PauseIcon /> : <PlayIcon />}
    </Button>
  )
}

function RateMenu({ rate, rates, onRateChange }: SpeechPlayerProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="xs" aria-label="Playback speed">
            {`${rate}\u00d7`}
          </Button>
        }
      />
      <DropdownMenuContent align="end" side="top">
        {rates.map((option) => (
          <DropdownMenuItem key={option} onClick={() => onRateChange(option)}>
            <span aria-hidden={option === rate ? undefined : true}>{`${option}\u00d7`}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function SpeechPlayer(props: SpeechPlayerProps) {
  const fraction = props.totalMs > 0 ? clamp(props.positionMs / props.totalMs) : 0
  const elapsed = formatTime(secondsOf({ ms: props.positionMs, rate: props.rate }))
  const total = formatTime(secondsOf({ ms: props.totalMs, rate: props.rate }))
  const remaining = formatTime(
    secondsOf({ ms: props.totalMs - props.positionMs, rate: props.rate }),
  )

  return (
    <div className="speech-player">
      <PlayButton {...props} />
      <Button variant="ghost" size="icon-sm" aria-label="Previous sentence" onClick={props.onBack}>
        <SkipBackIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Next sentence"
        data-speech-part="dock"
        onClick={props.onForward}
      >
        <SkipForwardIcon />
      </Button>
      {props.title === undefined ? null : (
        <span data-speech-part="dock" className="speech-player-title">
          {props.title}
        </span>
      )}
      <Scrubber fraction={fraction} ticks={props.ticks} onSeekFraction={props.onSeekFraction} />
      <span data-speech-part="dock" className="speech-player-time" aria-live="off">
        {`${elapsed} / ${total}`}
      </span>
      <span data-speech-part="pill" className="speech-player-time" aria-live="off">
        {`-${remaining}`}
      </span>
      <RateMenu {...props} />
      <Button variant="ghost" size="icon-sm" aria-label="Stop reading" onClick={props.onClose}>
        <XIcon />
      </Button>
      <span className="sr-only" aria-live="polite" aria-atomic>
        {props.playing ? 'Reading aloud' : 'Read aloud paused'}
      </span>
    </div>
  )
}
