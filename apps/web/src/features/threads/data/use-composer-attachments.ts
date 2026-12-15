import { useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { usesMultipartUpload, type SaidUpload } from '@dltech/atlas-core'
import type { SaidImageWire } from '@dltech/atlas-wire/web'

import {
  EAttachmentStatus,
  hasFailed,
  isUploading,
  AttachmentTransfers,
  planAttach,
  TOO_MANY_FILES,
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
import { createMultipart, discardUpload, presignUpload, putFile } from './composer-uploads-api'
import { encodeImage } from './image-encode'

export function useComposerAttachments() {
  const [held, setHeld] = useState<HeldAttachment[]>([])
  const heldRef = useRef<HeldAttachment[]>([])
  const transfers = useRef(new AttachmentTransfers())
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
      if (usesMultipartUpload(args.file.size)) return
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
      const { id, file } = args
      const onProgress = (progress: number) =>
        update((held) => withProgress({ held, id, progress }))
      try {
        const ready = await transfers.current.upload({
          id,
          presign: () => presignUpload(file),
          holds: () => heldRef.current.some((entry) => entry.id === id),
          discard: (pathname) => void discardUpload(pathname).catch(() => undefined),
          multipart: (reply) => createMultipart({ reply, file, onProgress }),
          put: (url) => putFile({ url, file, onProgress }),
        })
        if (ready) update((held) => withReady({ held, id, upload: ready }))
      } catch {
        if (!heldRef.current.some((entry) => entry.id === id)) return
        update((current) => withFailed({ held: current, id }))
        toast.error(uploadFailedNotice(file.name))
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
      transfers.current.cancel(id)
      commit(heldRef.current.filter((candidate) => candidate.id !== id))
      const owned = entry?.status === EAttachmentStatus.Ready && entry.sent !== true
      if (owned && entry.upload !== undefined) {
        void discardUpload(entry.upload.pathname).catch(() => undefined)
      }
    },
    [commit],
  )

  const clear = useCallback(() => {
    transfers.current.clear()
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
