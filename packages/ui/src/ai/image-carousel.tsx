'use client'

import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react'

import { Button } from '#components/button'
import { Dialog, DialogContent, DialogTitle } from '#components/dialog'
import { Spinner } from '#components/spinner'
import { cn } from '#lib/utils'

import { ImageZoom } from './image-zoom'
import {
  canStep,
  counterLabelOf,
  keyDeltaOf,
  type PathParts,
  shownPathOf,
  steppedIndex,
  swipeDeltaOf,
} from './image-carousel-model'

export interface CarouselImage {
  id: string
  alt: string
  path?: string | undefined
  src?: string | undefined
  failed?: boolean | undefined
}

export interface ImageCarouselDialogProps {
  images: readonly CarouselImage[]
  index: number
  open: boolean
  onIndexChange: (index: number) => void
  onOpenChange: (open: boolean) => void
  onDownload?: (() => void) | undefined
  downloading?: boolean
  restoreFocus?: boolean
}

type SwipeStart = { x: number; y: number; pointers: number }

function CarouselPath({ parts }: { parts: PathParts }) {
  return (
    <p
      data-carousel-path
      title={`${parts.folder}${parts.file}`}
      className="flex min-w-0 font-mono text-xs text-muted-foreground"
    >
      <span className="truncate">{parts.folder}</span>
      <span className="shrink-0">{parts.file}</span>
    </p>
  )
}

function CarouselHeader({
  image,
  counter,
  downloadable,
}: {
  image: CarouselImage | undefined
  counter: string | null
  downloadable: boolean
}) {
  const parts = image === undefined ? null : shownPathOf(image)
  return (
    <div className={cn('flex min-w-0 items-baseline gap-3', downloadable ? 'pr-16' : 'pr-8')}>
      {counter === null ? null : (
        <p data-carousel-counter className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {counter}
        </p>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <DialogTitle data-carousel-title className="truncate text-sm leading-tight">
          {image?.alt ?? 'Image'}
        </DialogTitle>
        {parts === null ? null : <CarouselPath parts={parts} />}
      </div>
    </div>
  )
}

function CarouselStage({
  image,
  onZoomedChange,
}: {
  image: CarouselImage
  onZoomedChange: (zoomed: boolean) => void
}) {
  if (image.src !== undefined)
    return (
      <ImageZoom key={image.id} src={image.src} alt={image.alt} onZoomedChange={onZoomedChange} />
    )
  if (image.failed === true)
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Image could not load
      </div>
    )
  return (
    <div className="flex h-full items-center justify-center text-muted-foreground">
      <Spinner />
    </div>
  )
}

export function ImageCarouselDialog({
  images,
  index,
  open,
  onIndexChange,
  onOpenChange,
  onDownload,
  downloading = false,
  restoreFocus = true,
}: ImageCarouselDialogProps) {
  const [zoomed, setZoomed] = useState(false)
  const swipe = useRef<SwipeStart | null>(null)
  const count = images.length
  const current = images[index]
  const counter = counterLabelOf({ index, count })

  const step = (delta: number) => {
    if (!canStep({ index, count, delta })) return
    setZoomed(false)
    onIndexChange(steppedIndex({ index, count, delta }))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = keyDeltaOf(event.key)
    if (delta === 0) return
    event.preventDefault()
    step(delta)
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') return
    const held = swipe.current
    if (held !== null) {
      swipe.current = { ...held, pointers: held.pointers + 1 }
      return
    }
    swipe.current = { x: event.clientX, y: event.clientY, pointers: 1 }
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const held = swipe.current
    if (held === null || event.pointerType === 'mouse') return
    swipe.current = null
    if (held.pointers > 1) return
    step(swipeDeltaOf({ dx: event.clientX - held.x, dy: event.clientY - held.y, zoomed }))
  }

  const handlePointerCancel = () => {
    swipe.current = null
  }

  return (
    <Dialog open={open && current !== undefined} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-[min(90vw,64rem)]"
        finalFocus={restoreFocus}
        onKeyDown={handleKeyDown}
      >
        <CarouselHeader image={current} counter={counter} downloadable={onDownload !== undefined} />
        {onDownload === undefined ? null : (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Download image"
            title="Download image"
            aria-busy={downloading}
            disabled={downloading || current?.failed === true}
            onClick={onDownload}
            className="absolute top-2 right-10"
          >
            {downloading ? <Spinner /> : <DownloadIcon />}
          </Button>
        )}
        <div
          data-carousel-stage
          className="relative h-[75vh]"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          {current === undefined ? null : (
            <CarouselStage image={current} onZoomedChange={setZoomed} />
          )}
          {canStep({ index, count, delta: -1 }) ? (
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous image"
              onClick={() => step(-1)}
              className="absolute top-1/2 left-2 -translate-y-1/2"
            >
              <ChevronLeftIcon />
            </Button>
          ) : null}
          {canStep({ index, count, delta: 1 }) ? (
            <Button
              variant="outline"
              size="icon"
              aria-label="Next image"
              onClick={() => step(1)}
              className="absolute top-1/2 right-2 -translate-y-1/2"
            >
              <ChevronRightIcon />
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
