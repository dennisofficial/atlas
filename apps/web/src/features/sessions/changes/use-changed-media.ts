'use client'

import { type ChangedFile as ChangedFileEntry, EChangeSide } from '@dltech/atlas-protocol'
import { useEffect, useState } from 'react'

import { fetchChangeContent } from './changes-api'

export type ChangedMediaState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; before: string | null; after: string | null }
  | { status: 'failed'; message: string }

type UrlSideArgs = {
  sessionId: string
  checkoutId: string
  path: string
  hash: string | null
  side: EChangeSide
}

const urlOf = (args: UrlSideArgs): Promise<string | null> =>
  args.hash === null
    ? Promise.resolve(null)
    : fetchChangeContent({
        sessionId: args.sessionId,
        checkoutId: args.checkoutId,
        path: args.path,
        side: args.side,
      }).then((signed) => signed.url)

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : 'the preview could not be loaded'

export function useChangedMedia(args: {
  sessionId: string
  checkoutId: string
  file: ChangedFileEntry
}): ChangedMediaState {
  const { sessionId, checkoutId, file } = args
  const [state, setState] = useState<ChangedMediaState>({ status: 'idle' })
  const { path, baseHash, currentHash } = file
  useEffect(() => {
    if (baseHash === null && currentHash === null) {
      setState({ status: 'idle' })
      return
    }
    let live = true
    setState({ status: 'loading' })
    void Promise.all([
      urlOf({ sessionId, checkoutId, path, hash: baseHash, side: EChangeSide.Base }),
      urlOf({ sessionId, checkoutId, path, hash: currentHash, side: EChangeSide.Current }),
    ]).then(
      ([before, after]) => {
        if (live) setState({ status: 'ready', before, after })
      },
      (failure: unknown) => {
        if (live) setState({ status: 'failed', message: messageOf(failure) })
      },
    )
    return () => {
      live = false
    }
  }, [sessionId, checkoutId, path, baseHash, currentHash])
  return state
}
