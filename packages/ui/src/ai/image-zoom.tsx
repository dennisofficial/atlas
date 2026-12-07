'use client'

import { MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react'
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import { Button } from '#components/button'
import { cn } from '#lib/utils'

import {
  DOUBLE_CLICK_SCALE,
  FIT_VIEW,
  MAX_SCALE,
  STEP_FACTOR,
  type ZoomBounds,
  type ZoomPoint,
  type ZoomView,
  panBy,
  wheelFactorOf,
  zoomAt,
  zoomLabelOf,
} from './image-zoom-model'

const boundsOf = (args: {
  stage: HTMLElement | null
  image: HTMLImageElement | null
}): ZoomBounds => ({
  stageWidth: args.stage?.clientWidth ?? 0,
  stageHeight: args.stage?.clientHeight ?? 0,
  imageWidth: args.image?.offsetWidth ?? 0,
  imageHeight: args.image?.offsetHeight ?? 0,
})

const pointIn = (args: { stage: HTMLElement; clientX: number; clientY: number }): ZoomPoint => {
  const rect = args.stage.getBoundingClientRect()
  return {
    x: args.clientX - rect.left - rect.width / 2,
    y: args.clientY - rect.top - rect.height / 2,
  }
}

const distanceOf = (points: readonly ZoomPoint[]): number => {
  const [first, second] = points
  if (first === undefined || second === undefined) return 0
  return Math.hypot(first.x - second.x, first.y - second.y)
}

const midpointOf = (points: readonly ZoomPoint[]): ZoomPoint => {
  const [first, second] = points
  if (first === undefined || second === undefined) return { x: 0, y: 0 }
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
}

function useWheelZoom(args: {
  stage: RefObject<HTMLDivElement | null>
  onZoom: (args: { factor: number; at: ZoomPoint }) => void
}) {
  const { stage, onZoom } = args
  useEffect(() => {
    const node = stage.current
    if (node === null) return undefined
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      onZoom({
        factor: wheelFactorOf({ deltaY: event.deltaY, pinch: event.ctrlKey }),
        at: pointIn({ stage: node, clientX: event.clientX, clientY: event.clientY }),
      })
    }
    node.addEventListener('wheel', handleWheel, { passive: false })
    return () => node.removeEventListener('wheel', handleWheel)
  }, [stage, onZoom])
}

export function ImageZoom(props: {
  src: string
  alt: string
  className?: string
  onZoomedChange?: (zoomed: boolean) => void
}) {
  const stage = useRef<HTMLDivElement | null>(null)
  const image = useRef<HTMLImageElement | null>(null)
  const pointers = useRef(new Map<number, ZoomPoint>())
  const pinch = useRef<{ distance: number; view: ZoomView } | null>(null)
  const [view, setView] = useState<ZoomView>(FIT_VIEW)
  const [dragging, setDragging] = useState(false)
  const bounds = useCallback(() => boundsOf({ stage: stage.current, image: image.current }), [])
  const zoomTo = useCallback(
    (args: { scale: (held: ZoomView) => number; at: ZoomPoint }) =>
      setView((held) =>
        zoomAt({ view: held, scale: args.scale(held), at: args.at, bounds: bounds() }),
      ),
    [bounds],
  )
  const handleWheelZoom = useCallback(
    (args: { factor: number; at: ZoomPoint }) =>
      zoomTo({ scale: (held) => held.scale * args.factor, at: args.at }),
    [zoomTo],
  )
  useWheelZoom({ stage, onZoom: handleWheelZoom })
  useEffect(() => setView(FIT_VIEW), [props.src])

  const center = { x: 0, y: 0 }
  const handleZoomIn = () => zoomTo({ scale: (held) => held.scale * STEP_FACTOR, at: center })
  const handleZoomOut = () => zoomTo({ scale: (held) => held.scale / STEP_FACTOR, at: center })
  const handleFit = () => setView(FIT_VIEW)

  const handleDoubleClick = (event: { clientX: number; clientY: number }) => {
    const node = stage.current
    if (node === null) return
    const at = pointIn({ stage: node, clientX: event.clientX, clientY: event.clientY })
    zoomTo({ scale: (held) => (held.scale > 1 ? 1 : DOUBLE_CLICK_SCALE), at })
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const node = stage.current
    if (node === null || event.button !== 0) return
    node.setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      pinch.current = { distance: distanceOf([...pointers.current.values()]), view }
    }
    setDragging(true)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const node = stage.current
    const held = pointers.current.get(event.pointerId)
    if (node === null || held === undefined) return
    const next = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, next)
    const start = pinch.current
    if (start !== null && pointers.current.size === 2) {
      const points = [...pointers.current.values()]
      const ratio = start.distance === 0 ? 1 : distanceOf(points) / start.distance
      const middle = midpointOf(points)
      const at = pointIn({ stage: node, clientX: middle.x, clientY: middle.y })
      setView(zoomAt({ view: start.view, scale: start.view.scale * ratio, at, bounds: bounds() }))
      return
    }
    const by = { x: next.x - held.x, y: next.y - held.y }
    setView((current) => panBy({ view: current, by, bounds: bounds() }))
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (pointers.current.size === 0) setDragging(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === '+' || event.key === '=') return handleZoomIn()
    if (event.key === '-') return handleZoomOut()
    if (event.key === '0') return handleFit()
  }

  const zoomed = view.scale > 1
  const { onZoomedChange } = props
  useEffect(() => onZoomedChange?.(zoomed), [zoomed, onZoomedChange])

  return (
    <div className={cn('relative flex h-full min-h-0 w-full', props.className)}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the stage takes pointer, wheel and key gestures; the toolbar below offers the same zoom as buttons */}
      <div
        ref={stage}
        data-image-zoom-stage
        tabIndex={-1}
        onDoubleClick={handleDoubleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden outline-none select-none',
          zoomed ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
        )}
      >
        <img
          ref={image}
          src={props.src}
          alt={props.alt}
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
          className={cn(
            'max-h-full max-w-full object-contain will-change-transform',
            !dragging && 'transition-transform duration-150 ease-out motion-reduce:transition-none',
          )}
        />
      </div>
      <div
        role="toolbar"
        aria-label="Zoom"
        className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg bg-popover/90 p-0.5 text-popover-foreground shadow-md ring-1 ring-border backdrop-blur-sm"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom out"
          disabled={!zoomed}
          onClick={handleZoomOut}
        >
          <MinusIcon />
        </Button>
        <span
          data-zoom-level
          className="min-w-12 text-center font-mono text-xs text-muted-foreground tabular-nums"
        >
          {zoomLabelOf(view)}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom in"
          disabled={view.scale >= MAX_SCALE}
          onClick={handleZoomIn}
        >
          <PlusIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Fit to view"
          disabled={!zoomed}
          onClick={handleFit}
        >
          <MaximizeIcon />
        </Button>
      </div>
    </div>
  )
}
