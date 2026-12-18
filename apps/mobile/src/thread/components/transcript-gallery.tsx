import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react'

import type { ThreadRow } from '../rows'
import { foldHidingRowOf } from '../turn-folds'
import { galleryOf } from '../photos/gallery'
import { subscribeGalleryClose } from '../photos/gallery-close'
import { openGallery, openPhoto } from '../photos/open-photo'
import { type Photo, updateGalleryPhotos } from '../photos/photo-store'

export type GalleryCentre = { rowId: string; focusY: number | undefined }

type TranscriptGalleryValue = {
  open: (args: { id: string; uri: string | undefined }) => boolean
  reportImageCentre: (args: { id: string; y: number }) => void
}

const TranscriptGalleryContext = createContext<TranscriptGalleryValue | undefined>(undefined)

let ownerSequence = 0

export const useTranscriptGallery = ({
  rows,
  visibleRows,
  sessionId,
  threadId,
  onOpenFold,
  onCentre,
}: {
  rows: readonly ThreadRow[]
  visibleRows: readonly ThreadRow[]
  sessionId: string | undefined
  threadId: string | undefined
  onOpenFold: (foldId: string) => void
  onCentre: (centre: GalleryCentre) => void
}): TranscriptGalleryValue => {
  const owner = useMemo(() => {
    ownerSequence += 1
    return `transcript-${ownerSequence}`
  }, [])
  const photos = useMemo(() => galleryOf(rows), [rows])
  const latest = useRef({ photos, rows, visibleRows, onOpenFold, onCentre })
  latest.current = { photos, rows, visibleRows, onOpenFold, onCentre }
  const centres = useRef(new Map<string, number>())
  const openedId = useRef<string | undefined>(undefined)
  const pendingCentre = useRef<GalleryCentre | undefined>(undefined)

  useEffect(() => {
    if (openedId.current !== undefined) updateGalleryPhotos({ id: openedId.current, photos })
  }, [photos])

  useEffect(() => {
    const pending = pendingCentre.current
    if (pending === undefined) return
    if (!visibleRows.some((row) => row.id === pending.rowId)) return
    pendingCentre.current = undefined
    latest.current.onCentre(pending)
  }, [visibleRows])

  useEffect(
    () =>
      subscribeGalleryClose((close) => {
        if (close.owner !== owner) return
        openedId.current = undefined
        const current = latest.current
        const photo = current.photos.find((candidate) => candidate.id === close.photoId)
        if (photo === undefined) return
        const centre = { rowId: photo.rowId, focusY: centres.current.get(photo.id) }
        const fold = foldHidingRowOf({
          rows: current.rows,
          visible: current.visibleRows,
          rowId: photo.rowId,
        })
        if (fold === undefined) {
          current.onCentre(centre)
          return
        }
        pendingCentre.current = centre
        current.onOpenFold(fold)
      }),
    [owner],
  )

  const open = useCallback(
    (args: { id: string; uri: string | undefined }): boolean => {
      const index = photos.findIndex((photo) => photo.id === args.id)
      if (index < 0) return false
      const uris = new Map<string, string>()
      if (args.uri !== undefined) uris.set(args.id, args.uri)
      openedId.current = openGallery({ photos, index, owner, sessionId, threadId, uris })
      return true
    },
    [owner, photos, sessionId, threadId],
  )

  const reportImageCentre = useCallback((args: { id: string; y: number }) => {
    centres.current.set(args.id, args.y)
  }, [])

  return useMemo(() => ({ open, reportImageCentre }), [open, reportImageCentre])
}

export const TranscriptGalleryProvider = ({
  value,
  children,
}: {
  value: TranscriptGalleryValue
  children: ReactNode
}) => (
  <TranscriptGalleryContext.Provider value={value}>{children}</TranscriptGalleryContext.Provider>
)

export const useImageCentreReport = () => useContext(TranscriptGalleryContext)?.reportImageCentre

export const useImageOpener = () => {
  const gallery = useContext(TranscriptGalleryContext)
  return useCallback(
    (args: { id: string; photo: Omit<Photo, 'uri'> & { uri: string | undefined } }): boolean => {
      if (gallery?.open({ id: args.id, uri: args.photo.uri }) === true) return true
      const { uri } = args.photo
      if (uri === undefined) return false
      openPhoto({ ...args.photo, uri })
      return true
    },
    [gallery],
  )
}
