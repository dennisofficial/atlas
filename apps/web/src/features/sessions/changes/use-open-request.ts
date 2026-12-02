'use client'

import { useEffect, useRef, type RefObject } from 'react'

import type { CheckoutOption } from '@dltech/atlas-session-details'
import type { ChangedFile as ChangedFileEntry } from '@dltech/atlas-protocol'

import {
  findChangedRow,
  resolveChangedPath,
} from '@/features/threads/panel/changes/focus-changed-path'

import { EPaneOpen, type PaneOpenRequest, checkoutPathOf, contextPathOf } from '../panel/pane-open'
import { changedFilesOf } from './rows'
import type { ChangesState } from './use-changes'

const scrolledIntoView = (row: Element): void => {
  if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center' })
}

export function useOpenRequest(args: {
  sessionId: string
  changes: ChangesState
  options: CheckoutOption[]
  selectedId: string | undefined
  select: (checkoutId: string) => void
  openChangedFile: (args: { checkoutId: string; file: ChangedFileEntry }) => void
  openRequest: PaneOpenRequest | undefined
  requestOpen: (request: { kind: EPaneOpen; path: string }) => void
  consumeOpenRequest: (id: number) => void
}): RefObject<HTMLDivElement | null> {
  const {
    sessionId,
    changes,
    options,
    selectedId,
    select,
    openChangedFile,
    openRequest,
    requestOpen,
    consumeOpenRequest,
  } = args
  const scroller = useRef<HTMLDivElement | null>(null)
  const pendingScroll = useRef<{ checkoutId: string; path: string } | undefined>(undefined)
  const handled = useRef(0)
  const requestId = openRequest?.id

  useEffect(() => {
    if (openRequest === undefined || openRequest.kind !== EPaneOpen.Changes) return
    if (handled.current === openRequest.id) return
    if (changes.status !== 'ready') return
    handled.current = openRequest.id
    const target = checkoutPathOf({ path: openRequest.path, options, selectedId })
    const checkout =
      target === undefined
        ? undefined
        : changes.checkouts.find((row) => row.checkoutId === target.checkoutId)
    const relative =
      target === undefined || checkout === undefined
        ? undefined
        : resolveChangedPath({
            files: changedFilesOf({ files: checkout.files, diffs: new Map() }),
            path: target.path,
          })
    const entry =
      relative === undefined || checkout === undefined
        ? undefined
        : checkout.files.find((file) => file.path === relative)
    if (
      target === undefined ||
      checkout === undefined ||
      relative === undefined ||
      entry === undefined
    ) {
      consumeOpenRequest(openRequest.id)
      requestOpen({
        kind:
          contextPathOf({ path: openRequest.path, sessionId }) === undefined
            ? EPaneOpen.File
            : EPaneOpen.Context,
        path: openRequest.path,
      })
      return
    }
    select(checkout.checkoutId)
    openChangedFile({ checkoutId: checkout.checkoutId, file: entry })
    pendingScroll.current = { checkoutId: checkout.checkoutId, path: relative }
    consumeOpenRequest(openRequest.id)
  }, [
    openRequest,
    changes,
    options,
    selectedId,
    select,
    openChangedFile,
    requestOpen,
    consumeOpenRequest,
    sessionId,
  ])

  useEffect(() => {
    const wanted = pendingScroll.current
    const root = scroller.current
    if (wanted === undefined || root === null || selectedId !== wanted.checkoutId) return
    const section = [...root.querySelectorAll('[data-changes-checkout]')].find(
      (node) => node.getAttribute('data-changes-checkout') === wanted.checkoutId,
    )
    if (section === undefined) return
    const row = findChangedRow({ root: section, path: wanted.path })
    if (row === null) return
    scrolledIntoView(row)
    pendingScroll.current = undefined
  }, [changes, selectedId, requestId])

  return scroller
}
