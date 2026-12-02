import { EChangeFileStatus, EChangeSide, type ChangedFile } from '@dltech/atlas-protocol'
import { type ChangeDiffLine, diffKeyOf, diffLines } from '@dltech/atlas-session-details'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { servedSidesMatch } from './change-diff-model'

export enum EChangeDiffLoad {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

export type TChangeDiffState =
  | { status: EChangeDiffLoad.Loading }
  | { status: EChangeDiffLoad.Ready; lines: readonly ChangeDiffLine[] }
  | { status: EChangeDiffLoad.Failed; message: string }

export type TChangeMediaState =
  | { status: EChangeDiffLoad.Loading }
  | { status: EChangeDiffLoad.Ready; url: string }
  | { status: EChangeDiffLoad.Failed; message: string }

export type TChangeMedia = { state: TChangeMediaState; retry: () => void; fail: () => void }

type TServedSide = { text: string; hash: string | null }

const CACHE_LIMIT = 20
const SIGNED_OUT_MESSAGE = 'Signed out'
const NO_PREVIEW_MESSAGE = 'No preview to show for this file.'
const IMAGE_FAILURE = 'The preview could not be loaded'
const LOAD_FAILURE = 'the diff could not be loaded'

const diffCache = new Map<string, readonly ChangeDiffLine[]>()

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : LOAD_FAILURE

const remember = (args: { key: string; lines: readonly ChangeDiffLine[] }): void => {
  diffCache.delete(args.key)
  diffCache.set(args.key, args.lines)
  for (const oldest of diffCache.keys()) {
    if (diffCache.size <= CACHE_LIMIT) return
    diffCache.delete(oldest)
  }
}

export const useChangeDiff = (args: {
  sessionId: string
  checkoutId: string
  file: ChangedFile
}): { state: TChangeDiffState; retry: () => void } => {
  const { api } = useAuth()
  const { sessionId, checkoutId, file } = args
  const key = diffKeyOf(file)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<TChangeDiffState>({ status: EChangeDiffLoad.Loading })
  useEffect(() => {
    const cached = diffCache.get(key)
    if (cached !== undefined) {
      remember({ key, lines: cached })
      setState({ status: EChangeDiffLoad.Ready, lines: cached })
      return
    }
    if (api === undefined) {
      setState({ status: EChangeDiffLoad.Failed, message: SIGNED_OUT_MESSAGE })
      return
    }
    let live = true
    setState({ status: EChangeDiffLoad.Loading })
    const readSide = async (side: {
      side: EChangeSide
      hash: string | null
    }): Promise<TServedSide> => {
      if (side.hash === null) return { text: '', hash: null }
      const signed = await api.sessions.changeContent.query({
        sessionId,
        checkoutId,
        path: file.path,
        side: side.side,
      })
      const response = await fetch(signed.url)
      if (!response.ok) throw new Error(`the change content answered ${response.status}`)
      return { text: await response.text(), hash: signed.hash }
    }
    const read = async (): Promise<readonly ChangeDiffLine[]> => {
      const [before, after] = await Promise.all([
        readSide({ side: EChangeSide.Base, hash: file.baseHash }),
        readSide({ side: EChangeSide.Current, hash: file.currentHash }),
      ])
      const lines = diffLines({ before: before.text, after: after.text })
      if (servedSidesMatch({ file, baseHash: before.hash, currentHash: after.hash })) {
        remember({ key, lines })
      }
      return lines
    }
    void read().then(
      (lines) => {
        if (live) setState({ status: EChangeDiffLoad.Ready, lines })
      },
      (failure: unknown) => {
        if (live) setState({ status: EChangeDiffLoad.Failed, message: messageOf(failure) })
      },
    )
    return () => {
      live = false
    }
  }, [api, sessionId, checkoutId, file, key, attempt])
  const retry = useCallback(() => setAttempt((held) => held + 1), [])
  return { state, retry }
}

export const useChangeMediaUrl = (args: {
  sessionId: string
  checkoutId: string
  file: ChangedFile
}): TChangeMedia => {
  const { api } = useAuth()
  const { sessionId, checkoutId, file } = args
  const side = file.status === EChangeFileStatus.Deleted ? EChangeSide.Base : EChangeSide.Current
  const hash = side === EChangeSide.Base ? file.baseHash : file.currentHash
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<TChangeMediaState>({ status: EChangeDiffLoad.Loading })
  useEffect(() => {
    if (hash === null) {
      setState({ status: EChangeDiffLoad.Failed, message: NO_PREVIEW_MESSAGE })
      return
    }
    if (api === undefined) {
      setState({ status: EChangeDiffLoad.Failed, message: SIGNED_OUT_MESSAGE })
      return
    }
    let live = true
    setState({ status: EChangeDiffLoad.Loading })
    api.sessions.changeContent.query({ sessionId, checkoutId, path: file.path, side }).then(
      (signed) => {
        if (live) setState({ status: EChangeDiffLoad.Ready, url: signed.url })
      },
      (failure: unknown) => {
        if (live) setState({ status: EChangeDiffLoad.Failed, message: messageOf(failure) })
      },
    )
    return () => {
      live = false
    }
  }, [api, sessionId, checkoutId, file, side, hash, attempt])
  const retry = useCallback(() => setAttempt((held) => held + 1), [])
  const fail = useCallback(
    () => setState({ status: EChangeDiffLoad.Failed, message: IMAGE_FAILURE }),
    [],
  )
  return { state, retry, fail }
}
