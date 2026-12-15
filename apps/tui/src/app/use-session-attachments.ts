import { useCallback, useMemo, useRef, useState } from 'react'
import { existsSync } from 'node:fs'
import { basename } from 'node:path'

import { type Attachment, type SaidUpload, usesMultipartUpload } from '@dltech/atlas-core'
import {
  MultipartUpload,
  storeImage,
  supportedMediaTypeOf,
  type UploadHandle,
} from '@dltech/atlas-client/session'

import type { ClipboardImage } from '../ui/clipboard-image'
import type { SessionApi } from './session-api'
import {
  attachmentsOfHeld,
  inlineableOf,
  restoredAttachmentsOf,
  type AttachmentPayload,
  type HeldAttachment,
} from './held-attachments'
import { putBytes, putImageOf, readBytes, readRangeOf } from './upload-put'

export type { AttachmentPayload, HeldAttachment } from './held-attachments'
export { restoredAttachmentsOf } from './held-attachments'

export type SessionAttachments = {
  media: readonly Attachment[]
  uploads: readonly SaidUpload[]
  payload: () => AttachmentPayload
  uploading: boolean
  held: readonly HeldAttachment[]
  attachImages: (images: readonly ClipboardImage[]) => void
  restore: (attachments: readonly Attachment[]) => void
  remove: (id: string) => void
  retain: (paths: readonly string[]) => void
  clear: () => void
  sent: () => void
  checkSendable: () => boolean
}

type InFlight = { handle: UploadHandle; discard: () => void }

export function useSessionAttachments(args: {
  api: SessionApi
  sessionId: string
  onProblem: (reason: string) => void
}): SessionAttachments {
  const [held, setHeld] = useState<readonly HeldAttachment[]>([])
  const heldRef = useRef<readonly HeldAttachment[]>(held)
  heldRef.current = held
  const problem = useRef(args.onProblem)
  problem.current = args.onProblem
  const inFlight = useRef(new Map<string, InFlight>())

  const update = useCallback((change: (current: readonly HeldAttachment[]) => HeldAttachment[]) => {
    const next = change(heldRef.current)
    heldRef.current = next
    setHeld(next)
  }, [])

  const patch = useCallback(
    (id: string, fields: Partial<HeldAttachment>) => {
      update((current) =>
        current.map((entry) => (entry.id === id ? { ...entry, ...fields } : entry)),
      )
    },
    [update],
  )

  const detached = useCallback(
    (id: string): boolean => !heldRef.current.some((entry) => entry.id === id),
    [],
  )

  const cancel = useCallback((id: string) => {
    const pending = inFlight.current.get(id)
    if (pending === undefined) return
    inFlight.current.delete(id)
    pending.handle.abort()
    pending.discard()
  }, [])

  const storeMedia = useCallback(
    async (entry: HeldAttachment, image: ClipboardImage) => {
      const hash = await storeImage({
        bytes: await readBytes(image.path),
        mediaType: supportedMediaTypeOf(image.mediaType),
        api: { presign: args.api.presignMedia, confirm: args.api.confirmMedia },
        put: putImageOf(putBytes),
        onProgress: () => undefined,
        onHandle: () => undefined,
      })
      patch(entry.id, { status: 'ready', media: { hash } })
    },
    [args.api, patch],
  )

  const storeUpload = useCallback(
    async (entry: HeldAttachment, image: ClipboardImage) => {
      const presigned = await args.api.presignUpload({
        name: basename(image.path),
        size: image.byteLength,
        mediaType: image.mediaType,
      })
      const discard = () => {
        void args.api.discardUpload(presigned.upload.pathname).catch(() => undefined)
      }
      if (detached(entry.id)) {
        discard()
        return
      }
      const handle = usesMultipartUpload(image.byteLength)
        ? new MultipartUpload({
            reply: presigned,
            read: readRangeOf(image.path),
            onProgress: () => undefined,
          }).start()
        : putBytes({
            url: presigned.uploadUrl,
            bytes: await readBytes(image.path),
            mediaType: image.mediaType,
            onProgress: () => undefined,
          })
      inFlight.current.set(entry.id, { handle, discard })
      try {
        await handle.done
      } finally {
        inFlight.current.delete(entry.id)
      }
      patch(entry.id, { status: 'ready', upload: presigned.upload })
    },
    [args.api, detached, patch],
  )

  const attachOne = useCallback(
    (image: ClipboardImage) => {
      const entry: HeldAttachment = {
        id: crypto.randomUUID(),
        path: image.path,
        name: basename(image.path),
        mediaType: image.mediaType,
        byteLength: image.byteLength,
        status: 'uploading',
      }

      if (!existsSync(image.path)) {
        problem.current(`could not attach ${entry.name}: it is not on disk any more`)
        return
      }

      update((current) => [...current, entry])

      const run = inlineableOf(image) ? storeMedia : storeUpload
      void run(entry, image).catch((failure: unknown) => {
        inFlight.current.delete(entry.id)
        if (detached(entry.id)) return
        const reason = failure instanceof Error ? failure.message : String(failure)
        patch(entry.id, { status: 'failed' })
        problem.current(`could not attach ${entry.name}: ${reason}`)
      })
    },
    [detached, patch, storeMedia, storeUpload, update],
  )

  const attachImages = useCallback(
    (images: readonly ClipboardImage[]) => {
      for (const image of images) attachOne(image)
    },
    [attachOne],
  )

  const restore = useCallback(
    (attachments: readonly Attachment[]) => {
      const incoming = restoredAttachmentsOf(attachments)
      if (incoming.length === 0) return
      update((current) => {
        const known = new Set(current.map((entry) => entry.id))
        return [...current, ...incoming.filter((entry) => !known.has(entry.id))]
      })
    },
    [update],
  )

  const remove = useCallback(
    (id: string) => {
      const entry = heldRef.current.find((candidate) => candidate.id === id)
      update((current) => current.filter((candidate) => candidate.id !== id))
      cancel(id)
      if (entry?.upload !== undefined && entry.status === 'ready') {
        void args.api.discardUpload(entry.upload.pathname).catch(() => undefined)
      }
    },
    [args.api, cancel, update],
  )

  const retain = useCallback(
    (paths: readonly string[]) => {
      const keep = new Set(paths)
      const dropped = heldRef.current.filter(
        (entry) => entry.restored !== true && !keep.has(entry.path),
      )
      if (dropped.length === 0) return
      update((current) =>
        current.filter((entry) => entry.restored === true || keep.has(entry.path)),
      )
      for (const entry of dropped) {
        cancel(entry.id)
        if (entry.status !== 'ready' || entry.upload === undefined) continue
        void args.api.discardUpload(entry.upload.pathname).catch(() => undefined)
      }
    },
    [args.api, cancel, update],
  )

  const clear = useCallback(() => {
    for (const entry of heldRef.current) {
      cancel(entry.id)
      if (entry.upload === undefined) continue
      void args.api.discardUpload(entry.upload.pathname).catch(() => undefined)
    }
    update(() => [])
  }, [args.api, cancel, update])

  const payload = useCallback(
    (): AttachmentPayload => ({
      media: attachmentsOfHeld(heldRef.current),
      uploads: heldRef.current.flatMap((entry) => entry.upload ?? []),
    }),
    [],
  )

  const sent = useCallback(() => {
    update(() => [])
  }, [update])

  const checkSendable = useCallback(
    (): boolean => heldRef.current.every((entry) => entry.status === 'ready'),
    [],
  )

  const media = useMemo(() => attachmentsOfHeld(held), [held])
  const uploads = useMemo(() => held.flatMap((entry) => entry.upload ?? []), [held])
  const uploading = useMemo(() => held.some((entry) => entry.status === 'uploading'), [held])

  return useMemo(
    () => ({
      media,
      uploads,
      payload,
      uploading,
      held,
      attachImages,
      restore,
      remove,
      retain,
      clear,
      sent,
      checkSendable,
    }),
    [
      attachImages,
      checkSendable,
      clear,
      held,
      media,
      payload,
      remove,
      retain,
      restore,
      sent,
      uploads,
      uploading,
    ],
  )
}
