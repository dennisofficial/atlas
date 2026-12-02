'use client'

import { type ChangedFile as ChangedFileEntry, EChangeSide } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { fetchChangeContent } from './changes-api'

export type SignedSideState =
  | { status: 'absent' }
  | { status: 'loading' }
  | { status: 'ready'; url: string; validUntil: number }
  | { status: 'failed'; message: string }

export type SignedSide = { state: SignedSideState; renew: () => void }

export type ChangedMedia = { before: SignedSide; after: SignedSide }

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : 'the preview could not be loaded'

function useSignedSide(args: {
  sessionId: string
  checkoutId: string
  path: string
  hash: string | null
  side: EChangeSide
}): SignedSide {
  const { sessionId, checkoutId, path, hash, side } = args
  const [state, setState] = useState<SignedSideState>({ status: 'absent' })
  const [signings, setSignings] = useState(0)
  useEffect(() => {
    if (hash === null) {
      setState({ status: 'absent' })
      return
    }
    let live = true
    setState((held) => (held.status === 'ready' && signings > 0 ? held : { status: 'loading' }))
    fetchChangeContent({ sessionId, checkoutId, path, side }).then(
      (signed) => {
        if (live) setState({ status: 'ready', url: signed.url, validUntil: signed.validUntil })
      },
      (failure: unknown) => {
        if (live) setState({ status: 'failed', message: messageOf(failure) })
      },
    )
    return () => {
      live = false
    }
  }, [sessionId, checkoutId, path, hash, side, signings])
  const renew = useCallback(() => {
    if (state.status !== 'ready' || Date.now() < state.validUntil) return
    setSignings((held) => held + 1)
  }, [state])
  return { state, renew }
}

export function useChangedMedia(args: {
  sessionId: string
  checkoutId: string
  file: ChangedFileEntry
}): ChangedMedia {
  const { sessionId, checkoutId, file } = args
  const before = useSignedSide({
    sessionId,
    checkoutId,
    path: file.path,
    hash: file.baseHash,
    side: EChangeSide.Base,
  })
  const after = useSignedSide({
    sessionId,
    checkoutId,
    path: file.path,
    hash: file.currentHash,
    side: EChangeSide.Current,
  })
  return { before, after }
}
