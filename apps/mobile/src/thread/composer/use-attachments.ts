import type { Attachment } from '@dltech/atlas-core'
import {
  AttachmentTransfers,
  EAttachmentStatus,
  hasFailed,
  isUploading,
  planAttach,
  TOO_MANY_FILES,
  uploadFailedNotice,
  withFailed,
  withProgress,
  withoutAttachment,
} from '@dltech/atlas-client/session'
import { randomUUID } from 'expo-crypto'
import { useCallback, useMemo, useRef, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import {
  attachRouteOf,
  attachmentsOf,
  EAttachRoute,
  fileOf,
  restoredHeldOf,
  startedAttachment,
  withMediaReady,
  withReady,
  withPreview,
  withRetrying,
  type HeldAttachment,
  type PickedFile,
} from './attachment-plan'
import { type EAttachSource, PICK_FAILED } from './attach-sources'
import { pickFrom } from './pick-from'
import { putBytes, sizeOfFile, type UploadHandle } from './put-bytes'
import { storeMedia } from './store-media'
import { createMultipart } from './upload-file'

const ATTACH_FAILED = "Couldn't attach the file"

export type ComposerAttachments = {
  held: readonly HeldAttachment[]
  attachments: Attachment[]
  uploading: boolean
  failed: boolean
  notice: string | null
  pick: (source: EAttachSource) => Promise<void>
  attachFiles: (files: readonly PickedFile[]) => void
  reportAttachFailed: () => void
  remove: (id: string) => void
  retry: (id: string) => void
  restore: (args: {
    attachments: readonly Attachment[]
    sessionId?: string | null | undefined
  }) => void
  clear: () => void
}

export function useAttachments(): ComposerAttachments {
  const { api } = useAuth()
  const [held, setHeld] = useState<HeldAttachment[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const heldRef = useRef<HeldAttachment[]>([])
  const mediaHandles = useRef(new Map<string, UploadHandle>())
  const transfers = useRef(new AttachmentTransfers())

  const commit = useCallback((next: HeldAttachment[]) => {
    heldRef.current = next
    setHeld(next)
  }, [])

  const update = useCallback(
    (change: (current: HeldAttachment[]) => HeldAttachment[]) => commit(change(heldRef.current)),
    [commit],
  )

  const holds = useCallback((id: string): boolean => {
    return heldRef.current.some((entry) => entry.id === id)
  }, [])

  const discard = useCallback(
    (pathname: string) => {
      void api?.composerUploads.discard.mutate({ pathname }).catch(() => undefined)
    },
    [api],
  )

  const uploadMedia = useCallback(
    async (args: { id: string; file: PickedFile }): Promise<boolean> => {
      if (api === undefined) return false
      try {
        const hash = await storeMedia({
          api: {
            presign: (input) => api.media.presign.mutate(input),
            confirm: (input) => api.media.confirm.mutate(input),
          },
          file: args.file,
          onProgress: (progress) =>
            update((current) => withProgress({ held: current, id: args.id, progress })),
          onHandle: (handle) => mediaHandles.current.set(args.id, handle),
        })
        if (!holds(args.id)) return true
        update((current) => withMediaReady({ held: current, id: args.id, hash }))
        return true
      } catch {
        return false
      } finally {
        mediaHandles.current.delete(args.id)
      }
    },
    [api, holds, update],
  )

  const upload = useCallback(
    async (args: { id: string; file: PickedFile }) => {
      try {
        const file =
          args.file.size > 0 ? args.file : { ...args.file, size: await sizeOfFile(args.file.uri) }
        if (
          attachRouteOf(file) === EAttachRoute.Media &&
          (await uploadMedia({ id: args.id, file }))
        )
          return
        const { id } = args
        if (!holds(id)) return
        if (api === undefined) throw new Error(ATTACH_FAILED)
        const { name, size, mediaType, uri, blob } = file
        const onProgress = (progress: number) =>
          update((held) => withProgress({ held, id, progress }))
        const ready = await transfers.current.upload({
          id,
          holds: () => holds(id),
          discard,
          presign: () => api.composerUploads.presign.mutate({ name, size, mediaType }),
          multipart: (reply) => createMultipart({ reply, file, onProgress }),
          put: (url) => putBytes({ url, uri, blob, mediaType, onProgress }),
        })
        if (ready) update((held) => withReady({ held, id, upload: ready }))
      } catch {
        if (!holds(args.id)) return
        update((current) => withFailed({ held: current, id: args.id }))
        setNotice(uploadFailedNotice(args.file.name))
      }
    },
    [api, discard, holds, update, uploadMedia],
  )

  const attach = useCallback(
    (files: PickedFile[]): void => {
      const plan = planAttach({ files, held: heldRef.current.length })
      setNotice(plan.droppedOverflow ? TOO_MANY_FILES : null)
      if (plan.accepted.length === 0) return
      const added = plan.accepted.map((file) => ({
        file,
        entry: startedAttachment({ id: randomUUID(), file }),
      }))
      update((current) => [...current, ...added.map((item) => item.entry)])
      for (const item of added) void upload({ id: item.entry.id, file: item.file })
    },
    [update, upload],
  )

  const pick = useCallback(
    async (source: EAttachSource) => {
      setNotice(null)
      try {
        const outcome = await pickFrom(source)
        if (outcome.notice !== null) setNotice(outcome.notice)
        if (outcome.files.length > 0) attach(outcome.files)
      } catch {
        setNotice(PICK_FAILED)
      }
    },
    [attach],
  )

  const reportAttachFailed = useCallback(() => setNotice(ATTACH_FAILED), [])

  const attachFiles = useCallback(
    (files: readonly PickedFile[]) => {
      if (files.length === 0) return
      const sized = files.map(async (file) =>
        file.size > 0 ? file : { ...file, size: await sizeOfFile(file.uri) },
      )
      Promise.all(sized).then(attach, reportAttachFailed)
    },
    [attach, reportAttachFailed],
  )

  const remove = useCallback(
    (id: string) => {
      const entry = heldRef.current.find((candidate) => candidate.id === id)
      mediaHandles.current.get(id)?.abort()
      mediaHandles.current.delete(id)
      transfers.current.cancel(id)
      commit(withoutAttachment({ held: heldRef.current, id }))
      if (entry?.status === EAttachmentStatus.Ready && entry.upload !== undefined)
        discard(entry.upload.pathname)
    },
    [commit, discard],
  )

  const retry = useCallback(
    (id: string) => {
      const entry = heldRef.current.find((candidate) => candidate.id === id)
      if (entry === undefined || entry.status !== EAttachmentStatus.Failed) return
      setNotice(null)
      update((current) => withRetrying({ held: current, id }))
      void upload({ id, file: fileOf(entry) })
    },
    [update, upload],
  )

  const restore = useCallback(
    (args: { attachments: readonly Attachment[]; sessionId?: string | null | undefined }) => {
      const incoming = restoredHeldOf(args.attachments)
      if (incoming.length === 0) return
      update((current) => {
        const known = new Set(current.map((entry) => entry.id))
        return [...current, ...incoming.filter((entry) => !known.has(entry.id))]
      })
      const sessionId = args.sessionId
      if (api === undefined || sessionId === undefined || sessionId === null) return
      for (const entry of incoming) {
        const hash = entry.hash
        if (hash === undefined) continue
        api.media.url
          .query({ sessionId, hash })
          .then((reply) =>
            update((current) => withPreview({ held: current, id: entry.id, uri: reply.url })),
          )
          .catch(() => undefined)
      }
    },
    [api, update],
  )

  const clear = useCallback(() => {
    for (const handle of mediaHandles.current.values()) handle.abort()
    mediaHandles.current.clear()
    transfers.current.clear()
    setNotice(null)
    commit([])
  }, [commit])

  const attachments = useMemo(() => attachmentsOf(held), [held])

  return {
    held,
    attachments,
    uploading: isUploading(held),
    failed: hasFailed(held),
    notice,
    pick,
    attachFiles,
    reportAttachFailed,
    remove,
    retry,
    restore,
    clear,
  }
}
