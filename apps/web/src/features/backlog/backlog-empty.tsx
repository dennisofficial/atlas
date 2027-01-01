import { FilterX, ListTodo, Plus, SearchX } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'

function BacklogEmpty({
  Icon,
  title,
  description,
  children,
}: {
  Icon: LucideIcon
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{children}</EmptyContent>
    </Empty>
  )
}

export function NoOpenItems({
  search,
  filtered,
  onAdd,
  onClearSearch,
  onClearFilter,
}: {
  search: string
  filtered: boolean
  onAdd: () => void
  onClearSearch: () => void
  onClearFilter?: (() => void) | undefined
}) {
  if (search !== '') {
    return (
      <BacklogEmpty
        Icon={SearchX}
        title={`No open items match “${search}”`}
        description="Shipped and dropped items that match are below."
      >
        <Button size="sm" variant="outline" onClick={onClearSearch}>
          Clear search
        </Button>
      </BacklogEmpty>
    )
  }
  if (filtered && onClearFilter !== undefined) {
    return (
      <BacklogEmpty
        Icon={FilterX}
        title="No open items with this filter"
        description="Other routines of this project can have open items."
      >
        <Button size="sm" variant="outline" onClick={onClearFilter}>
          Show all items
        </Button>
      </BacklogEmpty>
    )
  }
  return (
    <BacklogEmpty
      Icon={ListTodo}
      title="Nothing open in the backlog"
      description="You and your agents share this list. Agents add what they find, take items to work on, and ask you here when they need a decision."
    >
      <Button size="sm" onClick={onAdd}>
        <Plus data-icon="inline-start" />
        Add item
      </Button>
    </BacklogEmpty>
  )
}
