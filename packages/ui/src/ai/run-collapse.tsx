import { ChevronUpIcon } from 'lucide-react'

export interface RunCollapseProps {
  onCollapse: () => void
}

export function RunCollapse({ onCollapse }: RunCollapseProps) {
  return (
    <button
      type="button"
      data-slot="run-collapse"
      aria-expanded
      onClick={onCollapse}
      className="flex w-full items-center gap-3 rounded-md py-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex items-center gap-1">
        <span>Collapse run</span>
        <ChevronUpIcon className="size-3.5" />
      </span>
      <span className="h-px flex-1 bg-border" />
    </button>
  )
}
