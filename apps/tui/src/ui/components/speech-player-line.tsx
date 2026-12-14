import type { TextNodeRenderable } from '@opentui/core'
import React, { useEffect, useRef } from 'react'

import {
  ESpeechClip,
  type ISpeechPlayerState,
  speechPositionMs,
  speechTotalMs,
} from '@dltech/atlas-core'

import { subscribeTicker } from '../hooks/use-shimmer-clock'
import { theme } from '../theme'

export const PLAYING_GLYPH = '❚❚'

export const PAUSED_GLYPH = '▶'

export const LOADING_GLYPH = '⠿'

export const SPEECH_HINTS = 'ctrl+s play  ctrl+←→ sentence  ctrl+⇧←→ speed  ctrl+x stop'

export const SPEECH_TICK_MS = 250

const clockOf = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export const speechGlyphOf = (state: ISpeechPlayerState): string => {
  if (state.clips[state.index] === ESpeechClip.Loading) return LOADING_GLYPH
  return state.playing ? PLAYING_GLYPH : PAUSED_GLYPH
}

export const speechTimesOf = (state: ISpeechPlayerState): { elapsed: string; total: string } => ({
  elapsed: clockOf(speechPositionMs(state) / state.rate),
  total: clockOf(speechTotalMs(state) / state.rate),
})

const sentenceOf = (state: ISpeechPlayerState): string => state.segments[state.index]?.display ?? ''

const clipTo = (text: string, room: number): string => {
  if (room <= 0) return ''
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= room) return flat
  if (room <= 1) return flat.slice(0, room)
  return `${flat.slice(0, room - 1)}…`
}

export function SpeechPlayerLine(props: {
  state: ISpeechPlayerState
  width: number
  positionMs: () => number
}): React.ReactNode {
  const elapsedRef = useRef<TextNodeRenderable>(null)
  const latest = useRef(props)
  latest.current = props

  const times = speechTimesOf(props.state)
  const glyph = speechGlyphOf(props.state)
  const chip = ` ${props.state.rate}× `
  const tail = `  ${SPEECH_HINTS}`
  const headLength = `${glyph} ${times.elapsed} / ${times.total}`.length
  const room = props.width - headLength - chip.length - tail.length - 4
  const sentence = clipTo(sentenceOf(props.state), room)

  useEffect(() => {
    const write = (): void => {
      const node = elapsedRef.current
      if (node === null) return
      node.children = [clockOf(latest.current.positionMs() / latest.current.state.rate)]
    }
    write()
    return subscribeTicker({ intervalMs: SPEECH_TICK_MS, onTick: write })
  }, [])

  return (
    <box flexDirection="column" flexShrink={0} paddingLeft={2} paddingRight={2}>
      <text>
        <span fg={theme.accent}>{`${glyph} `}</span>
        <span ref={elapsedRef} fg={theme.accent}>
          {times.elapsed}
        </span>
        <span fg={theme.accent}>{` / ${times.total} `}</span>
        <span fg={theme.body} bg={theme.hoverBg}>
          {chip}
        </span>
        <span fg={theme.dim}>{` ${sentence}`}</span>
        <span fg={theme.hint}>{tail}</span>
      </text>
    </box>
  )
}
