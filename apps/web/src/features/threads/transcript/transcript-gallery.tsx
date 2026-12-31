'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'

import type { ChatHandle } from '@dltech/atlas-ui/ai/chat'
import { type CarouselImage, ImageCarouselDialog } from '@dltech/atlas-ui/ai/image-carousel'
import {
  type MessageImage,
  type MessageImageOpen,
  MessageImageOpenProvider,
} from '@dltech/atlas-ui/ai/message-images'

import { downloadGalleryImage } from '@/features/sessions/downloads/download-gallery-image'
import { useDownload } from '@/features/sessions/downloads/use-download'

import { gallerySourceUrlOf } from '../data/gallery-source'
import { galleryKeyOf, galleryOf, type GalleryEntry } from '../data/transcript-gallery'
import type { Turn } from '../data/transcript-turns'

type GalleryOpen = (args: { turnId: string; image: MessageImage }) => void

type GalleryValue = { open: GalleryOpen; pendingReveal: string | null; settleReveal: () => void }

export type FoldReveal = { pending: boolean; settle: () => void }

type Shown = { turnId: string; id: string; fallback: MessageImage | null }

type Loaded = { src?: string | undefined; failed?: boolean | undefined }

const GalleryContext = createContext<GalleryValue | null>(null)

const FoldRevealContext = createContext<FoldReveal | null>(null)

export const useFoldReveal = (): FoldReveal | null => useContext(FoldRevealContext)

const NEIGHBOURS = [0, 1, -1]

export const gallerySelectorOf = (id: string): string => `[data-gallery-image="${CSS.escape(id)}"]`

function useGalleryLoads(args: {
  sessionId: string
  entries: readonly GalleryEntry[]
  index: number
}) {
  const { sessionId, entries, index } = args
  const [loads, setLoads] = useState<ReadonlyMap<string, Loaded>>(new Map())
  const started = useRef(new Set<string>())
  const seed = useCallback((key: string, src: string) => {
    started.current.add(key)
    setLoads((held) => new Map(held).set(key, { src }))
  }, [])
  useEffect(() => {
    if (index < 0) return
    for (const offset of NEIGHBOURS) {
      const entry = entries[index + offset]
      if (entry === undefined || started.current.has(entry.key)) continue
      started.current.add(entry.key)
      const settle = (loaded: Loaded) => setLoads((held) => new Map(held).set(entry.key, loaded))
      gallerySourceUrlOf({ sessionId, source: entry.source })
        .then((src) => settle(src === undefined ? { failed: true } : { src }))
        .catch(() => settle({ failed: true }))
    }
  }, [sessionId, entries, index])
  return { loads, seed }
}

export function TranscriptGallery({
  sessionId,
  turns,
  chatRef,
  children,
}: {
  sessionId: string
  turns: readonly Turn[]
  chatRef: RefObject<ChatHandle | null>
  children: ReactNode
}) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [pendingReveal, setPendingReveal] = useState<string | null>(null)
  const opened = shown !== null
  const entries = useMemo(() => (opened ? galleryOf(turns) : []), [opened, turns])
  const shownKey = shown === null ? null : galleryKeyOf(shown)
  const index = shownKey === null ? -1 : entries.findIndex((entry) => entry.key === shownKey)
  const { loads, seed } = useGalleryLoads({ sessionId, entries, index })

  const handleOpen = useCallback<GalleryOpen>(
    (args) => {
      seed(galleryKeyOf({ turnId: args.turnId, id: args.image.id }), args.image.src)
      setPendingReveal(null)
      setShown({ turnId: args.turnId, id: args.image.id, fallback: args.image })
    },
    [seed],
  )
  const settleReveal = useCallback(() => setPendingReveal(null), [])
  const value = useMemo<GalleryValue>(
    () => ({ open: handleOpen, pendingReveal, settleReveal }),
    [handleOpen, pendingReveal, settleReveal],
  )

  const images = useMemo<readonly CarouselImage[]>(() => {
    if (index < 0) return shown?.fallback == null ? [] : [shown.fallback]
    return entries.map((entry) => ({
      id: entry.id,
      alt: entry.alt,
      path: entry.path,
      ...loads.get(entry.key),
    }))
  }, [entries, loads, shown, index])

  const shownImage = images[Math.max(index, 0)]

  const handleIndexChange = (next: number) => {
    const entry = entries[next]
    if (entry === undefined) return
    setShown({ turnId: entry.turnId, id: entry.id, fallback: null })
  }

  const handleOpenChange = (open: boolean) => {
    if (open || shown === null) return
    setShown(null)
    if (entries[index]?.folded === true) setPendingReveal(shown.turnId)
    chatRef.current?.centerWithinItem({
      itemId: shown.turnId,
      selector: gallerySelectorOf(shown.id),
    })
  }

  const { downloading, start } = useDownload(() =>
    downloadGalleryImage({ sessionId, source: entries[index]?.source, image: shownImage }),
  )

  return (
    <GalleryContext.Provider value={value}>
      {children}
      <ImageCarouselDialog
        images={images}
        index={Math.max(index, 0)}
        open={shown !== null}
        restoreFocus={false}
        onIndexChange={handleIndexChange}
        onOpenChange={handleOpenChange}
        onDownload={start}
        downloading={downloading}
      />
    </GalleryContext.Provider>
  )
}

export function GalleryTurn({ turnId, children }: { turnId: string; children: ReactNode }) {
  const gallery = useContext(GalleryContext)
  const open = gallery?.open ?? null
  const handleOpen = useMemo<MessageImageOpen | null>(
    () => (open === null ? null : (image) => open({ turnId, image })),
    [open, turnId],
  )
  const pending = gallery?.pendingReveal === turnId
  const settle = gallery?.settleReveal
  const reveal = useMemo<FoldReveal | null>(
    () => (settle === undefined ? null : { pending, settle }),
    [pending, settle],
  )
  return (
    <MessageImageOpenProvider value={handleOpen}>
      <FoldRevealContext.Provider value={reveal}>{children}</FoldRevealContext.Provider>
    </MessageImageOpenProvider>
  )
}
