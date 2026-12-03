'use client'

import { EReturnResult, type ReturnOutcome } from '@dltech/atlas-core'
import { CircleCheckIcon, CircleXIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@dltech/atlas-ui/components/trace'

import { useCardOutcome } from '@/features/auth/browser-return'

import type { SignInItem } from '../data/transcript-items'
import { beginSignIn } from '../sign-in/begin-sign-in'
import { TranscriptMcpMark } from './mcp-icons'

const NEW_TAB = 'opens in a new tab'

const durableOutcomeOf = (item: SignInItem): ReturnOutcome | undefined => {
  if (item.result === undefined) return undefined
  if (item.result === 'connected') return { result: EReturnResult.Connected }
  return item.reason === undefined
    ? { result: EReturnResult.Failed }
    : { result: EReturnResult.Failed, reason: item.reason }
}

export function TranscriptSignIn({ item }: { item: SignInItem }) {
  const [begun, setBegun] = useState(false)
  const outcome = useCardOutcome({
    key: item.id,
    durable: begun ? undefined : durableOutcomeOf(item),
  })

  const handleSignIn = () => {
    setBegun(true)
    void beginSignIn(item)
  }

  if (outcome?.result === EReturnResult.Connected)
    return (
      <Trace>
        <TraceLine>
          <TraceIcon>
            <CircleCheckIcon />
          </TraceIcon>
          <TraceTitle>Signed in to {item.title}</TraceTitle>
        </TraceLine>
      </Trace>
    )

  if (outcome?.result === EReturnResult.Failed)
    return (
      <Trace>
        <TraceLine status="error">
          <TraceIcon>
            <CircleXIcon />
          </TraceIcon>
          <TraceTitle>Could not sign in to {item.title}</TraceTitle>
          {outcome.reason === undefined ? null : (
            <TraceDescription className="min-w-0 flex-1 truncate">
              {outcome.reason}
            </TraceDescription>
          )}
          <Button size="xs" variant="outline" onClick={handleSignIn}>
            Try again
          </Button>
        </TraceLine>
      </Trace>
    )

  return (
    <Trace>
      <TraceLine>
        <TraceIcon>
          <TranscriptMcpMark server={item.subject} />
        </TraceIcon>
        <TraceTitle>{item.title} needs a sign-in</TraceTitle>
        <TraceDescription>{NEW_TAB}</TraceDescription>
        <Button size="xs" variant="outline" onClick={handleSignIn}>
          Sign in
        </Button>
      </TraceLine>
    </Trace>
  )
}
