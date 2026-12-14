import { ESpeechClip } from '@dltech/atlas-core'
import type { IMarkdownSpeech } from '@dltech/atlas-ui-native'
import { type ElementRef, type RefObject, useCallback, useEffect, useRef } from 'react'
import type { View } from 'react-native'

import { EMessageAuthor, type MessageRow } from '../rows'
import { EReadAloudGlyph } from './read-aloud-glyph'
import { useSpeechFollowRequest } from './speech-follow-context'
import { useSpeech } from './speech-provider'

export interface IMessageReadAloud {
  messageNodeRef: RefObject<ElementRef<typeof View> | null>
  readAloud: boolean
  glyph: EReadAloudGlyph
  markdown: IMarkdownSpeech | undefined
  handleReadAloud: () => void
}

export const useMessageReadAloud = ({ row }: { row: MessageRow }): IMessageReadAloud => {
  const speech = useSpeech()
  const follow = useSpeechFollowRequest()
  const messageNodeRef = useRef<ElementRef<typeof View>>(null)
  const readAloud = speech?.available === true && row.author === EMessageAuthor.Atlas
  const activeKey = speech?.activeKey ?? null
  const playing = speech?.state.playing === true
  const followRef = useRef(follow)
  followRef.current = follow
  const speechRef = useRef(speech)
  speechRef.current = speech
  useEffect(() => {
    const current = speechRef.current
    const request = followRef.current
    if (request === undefined || current === undefined) return
    if (current.activeMessageId !== row.id || !current.state.playing) return
    const count = current.state.segments.length
    const focusFraction = count === 0 ? 0 : (current.state.index + 0.5) / count
    request({ node: messageNodeRef.current, messageId: row.id, focusFraction })
  }, [row.id, activeKey, playing])
  const glyph = (): EReadAloudGlyph => {
    if (speech === undefined || speech.activeMessageId !== row.id) return EReadAloudGlyph.Idle
    if (speech.state.clips[speech.state.index] === ESpeechClip.Loading)
      return EReadAloudGlyph.Loading
    return speech.state.playing ? EReadAloudGlyph.Playing : EReadAloudGlyph.Paused
  }
  const handleReadAloud = useCallback(() => {
    speech?.open({ messageId: row.id, markdown: row.text })
  }, [speech, row.id, row.text])
  return {
    messageNodeRef,
    readAloud,
    glyph: glyph(),
    markdown: speech?.markdownFor(row.id),
    handleReadAloud,
  }
}
