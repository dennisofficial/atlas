import React, { useMemo } from 'react'

import {
  ESpeechClip,
  type ISpeechPlayerState,
  speechPositionMs,
  speechTotalMs,
} from '@dltech/atlas-core'

import { theme } from '../theme'
import { Spans, type Span } from './spans'

export const PLAYING_GLYPH = '❚❚'

export const PAUSED_GLYPH = '▶'

export const LOADING_GLYPH = '⠿'

export const SPEECH_HINTS = 'ctrl+s play  ctrl+←→ sentence  ctrl+⇧←→ speed  ctrl+x stop'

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

export function speechSpansOf(args: { state: ISpeechPlayerState; width: number }): readonly Span[] {
  const times = speechTimesOf(args.state)
  const head = `${speechGlyphOf(args.state)} ${times.elapsed} / ${times.total}`
  const chip = ` ${args.state.rate}× `
  const tail = `  ${SPEECH_HINTS}`
  const room = args.width - head.length - chip.length - tail.length - 4
  return [
    { text: `${head} `, fg: theme.accent },
    { text: chip, fg: theme.body, bg: theme.hoverBg },
    { text: ` ${clipTo(sentenceOf(args.state), room)}`, fg: theme.dim },
    { text: tail, fg: theme.hint },
  ]
}

export function SpeechPlayerLine(props: {
  state: ISpeechPlayerState
  width: number
}): React.ReactNode {
  const spans = useMemo(
    () => speechSpansOf({ state: props.state, width: props.width }),
    [props.state, props.width],
  )
  return (
    <box flexDirection="column" flexShrink={0} paddingLeft={2} paddingRight={2}>
      <text>
        <Spans spans={spans} />
      </text>
    </box>
  )
}
