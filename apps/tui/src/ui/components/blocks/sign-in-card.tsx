import React, { useState } from 'react'

import type { SignInEntry } from '@dltech/atlas-client/transcript'
import { EReturnResult, type ReturnOutcome } from '@dltech/atlas-core'

import { useCardOutcome } from '../../../app/browser-return/use-return-outcome'
import { useClickRegion } from '../../hooks/use-click-region'
import { glyph, theme, TRANSCRIPT_INSET } from '../../theme'

const SIGN_IN_LABEL = 'Sign in'

const TRY_AGAIN_LABEL = 'Try again'

const REASON_INDENT = '  '

const durableOutcomeOf = (entry: SignInEntry): ReturnOutcome | undefined => {
  if (entry.result === undefined) return undefined
  if (entry.result === 'connected') return { result: EReturnResult.Connected }
  return entry.reason === undefined
    ? { result: EReturnResult.Failed }
    : { result: EReturnResult.Failed, reason: entry.reason }
}

export function SignInCard(props: {
  entry: SignInEntry
  width: number
  onBegin?: ((entry: SignInEntry) => void) | undefined
}): React.ReactNode {
  const { entry } = props
  const { title: name } = entry
  const [begun, setBegun] = useState(false)
  const outcome = useCardOutcome({
    key: entry.key,
    durable: begun ? undefined : durableOutcomeOf(entry),
  })
  const connected = outcome?.result === EReturnResult.Connected
  const failed = outcome?.result === EReturnResult.Failed
  const reason = outcome?.result === EReturnResult.Failed ? outcome.reason : undefined
  const inner = Math.max(1, props.width - TRANSCRIPT_INSET)

  const handleOpen = () => {
    props.onBegin?.(entry)
  }

  const handleRetry = () => {
    if (props.onBegin === undefined) return
    setBegun(true)
    props.onBegin(entry)
  }

  const open = useClickRegion(
    outcome === undefined && props.onBegin !== undefined ? handleOpen : undefined,
  )
  const retry = useClickRegion(failed && props.onBegin !== undefined ? handleRetry : undefined)

  const marker = connected ? glyph.passed : failed ? glyph.failed : glyph.available
  const mark = connected ? theme.ok : failed ? theme.warn : theme.hint
  const heading = connected ? theme.dim : failed ? theme.warn : theme.meta
  const title = connected
    ? `Signed in to ${name}`
    : failed
      ? `Could not sign in to ${name}`
      : `${name} needs a sign-in`

  return (
    <box flexDirection="column" marginBottom={1} flexShrink={0} width={props.width}>
      <text wrapMode="none" width={inner} flexShrink={0} {...open.handlers} {...open.wash}>
        <span fg={mark}>{`${marker} `}</span>
        <span fg={heading}>{title}</span>
        {outcome === undefined ? <span fg={theme.dim}>{`  ${SIGN_IN_LABEL}`}</span> : null}
      </text>
      {reason === undefined ? null : (
        <text width={inner} flexShrink={0} fg={theme.dim}>{`${REASON_INDENT}${reason}`}</text>
      )}
      {failed && props.onBegin !== undefined ? (
        <text wrapMode="none" width={inner} flexShrink={0} {...retry.handlers} {...retry.wash}>
          <span fg={theme.hint}>{`${REASON_INDENT}${glyph.retry} ${TRY_AGAIN_LABEL}`}</span>
        </text>
      ) : null}
    </box>
  )
}
