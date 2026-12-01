import { useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import type { SaidUpload } from '@dltech/atlas-core'
import type { SaidImageWire } from '@dltech/atlas-wire/web'

import {
  EAttachmentStatus,
  hasFailed,
  isUploading,
  planAttach,
  TOO_MANY_FILES,
  tooLargeNotice,
  uploadFailedNotice,
  withFailed,
  withProgress,
} from '@dltech/atlas-client/session'

import {
  attachmentsOf,
  chipOf,
  fitsInline,
  restoredAttachmentsOf,
  RETRY_FAILED_FILES,
  startedAttachment,
  uploadsOf,
  withInline,
  withReady,
  withRetrying,
  type HeldAttachment,
} from './composer-attachments'
import { isImageFile } from './composer-images'
import type { UploadHandle } from '@dltech/atlas-client/session'
import { discardUpload, presignUpload, putFile } from './composer-uploads-api'
import { encodeImage } from './image-encode'

export function useComposerAttachments() {
  const [held, setHeld] = useState<HeldAttachment[]>([])
  const heldRef = useRef<HeldAttachment[]>([])
  const handles = useRef(new Map<string, UploadHandle>())
  const sequence = useRef(0)

  const commit = useCallback((next: HeldAttachment[]) => {
    heldRef.current = next
    setHeld(next)
  }, [])

  const update = useCallback(
    (change: (current: HeldAttachment[]) => HeldAttachment[]) => commit(change(heldRef.current)),
    [commit],
  )

  const inline = useCallback(
    async (args: { id: string; file: File }) => {
      sequence.current += 1
      try {
        const image: SaidImageWire = await encodeImage({
          file: args.file,
          index: sequence.current,
        })
        const present = heldRef.current.some((entry) => entry.id === args.id)
        if (present && fitsInline({ held: heldRef.current, image })) {
          update((current) => withInline({ held: current, id: args.id, image }))
        }
      } catch {
        return
      }
    },
    [update],
  )

  const upload = useCallback(
    async (args: { id: string; file: File }) => {
      try {
        const reply = await presignUpload(args.file)
        if (!heldRef.current.some((entry) => entry.id === args.id)) {
          void discardUpload(reply.upload.pathname).catch(() => undefined)
          return
        }
        const handle = putFile({
          url: reply.uploadUrl,
          file: args.file,
          onProgress: (progress) =>
            update((current) => withProgress({ held: current, id: args.id, progress })),
        })
        handles.current.set(args.id, handle)
        await handle.done
        if (!heldRef.current.some((entry) => entry.id === args.id)) {
          void discardUpload(reply.upload.pathname).catch(() => undefined)
          return
        }
        update((current) => withReady({ held: current, id: args.id, upload: reply.upload }))
      } catch {
        if (!heldRef.current.some((entry) => entry.id === args.id)) return
        update((current) => withFailed({ held: current, id: args.id }))
        toast.error(uploadFailedNotice(args.file.name))
      } finally {
        handles.current.delete(args.id)
      }
    },
    [update],
  )

  const retry = useCallback(
    (id: string) => {
      const entry = heldRef.current.find((candidate) => candidate.id === id)
      if (entry === undefined || entry.status !== EAttachmentStatus.Failed) return
      const file = entry.file
      if (file === undefined) return
      update((current) => withRetrying({ held: current, id }))
      void upload({ id, file })
    },
    [update, upload],
  )

  const attach = useCallback(
    (files: File[]): void => {
      const plan = planAttach({ files, held: heldRef.current.length })
      for (const file of plan.oversize) toast.error(tooLargeNotice(file.name))
      if (plan.droppedOverflow) toast.error(TOO_MANY_FILES)
      if (plan.accepted.length === 0) return
      const added = plan.accepted.map((file) => ({
        file,
        entry: startedAttachment({ id: crypto.randomUUID(), file }),
      }))
      update((current) => [...current, ...added.map((item) => item.entry)])
      for (const { file, entry } of added) {
        void upload({ id: entry.id, file })
        if (isImageFile(file)) void inline({ id: entry.id, file })
      }
    },
    [update, upload, inline],
  )

  const remove = useCallback(
    (id: string) => {
      const entry = heldRef.current.find((candidate) => candidate.id === id)
      handles.current.get(id)?.abort()
      handles.current.delete(id)
      commit(heldRef.current.filter((candidate) => candidate.id !== id))
      const owned = entry?.status === EAttachmentStatus.Ready && entry.sent !== true
      if (owned && entry.upload !== undefined) {
        void discardUpload(entry.upload.pathname).catch(() => undefined)
      }
    },
    [commit],
  )

  const clear = useCallback(() => {
    handles.current.clear()
    commit([])
  }, [commit])

  const restore = useCallback(
    (args: { uploads: readonly SaidUpload[]; images: readonly SaidImageWire[] }) => {
      const restored = restoredAttachmentsOf({
        ...args,
        idOf: () => crypto.randomUUID(),
      })
      if (restored.length > 0) update((current) => [...current, ...restored])
    },
    [update],
  )

  const attachments = useMemo(() => held.map(chipOf), [held])
  const uploading = isUploading(held)
  const failed = hasFailed(held)

  const checkSendable = (): boolean => {
    if (failed) toast.error(RETRY_FAILED_FILES)
    return !failed
  }

  return {
    uploads: uploadsOf(held),
    attachments: attachmentsOf(held),
    uploading,
    attach,
    remove,
    retry,
    clear,
    restore,
    checkSendable,
    composerProps: {
      attachments,
      onAttachFiles: attach,
      onRemoveAttachment: remove,
      onRetryAttachment: retry,
    },
  }
}
