import { type PointerEvent, type ReactNode, type Ref, useState } from 'react'

import { cn } from '@dltech/atlas-ui/lib/utils'

import { GROUP_CARD_CLASS, groupCardOf, isMousePointer } from './project-card-state'

export function ProjectCard({
  selected,
  dragging = false,
  cardRef,
  children,
}: {
  selected: boolean
  dragging?: boolean
  cardRef?: Ref<HTMLElement>
  children: ReactNode
}) {
  const [hovered, setHovered] = useState(false)
  const handlePointerEnter = (event: PointerEvent) => setHovered(isMousePointer(event.pointerType))
  const handlePointerLeave = () => setHovered(false)
  const card = groupCardOf({ selected, hovered })
  return (
    <section
      ref={cardRef}
      data-card={card}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={cn(
        'flex flex-col gap-0.5 rounded-xl p-1 transition-colors',
        GROUP_CARD_CLASS[card],
        dragging && 'bg-sidebar-accent shadow-lg ring-1 ring-primary/30',
      )}
    >
      {children}
    </section>
  )
}
