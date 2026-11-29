import type { ReactNode } from 'react'
import { ChevronRightIcon } from 'lucide-react'

export interface WorkedDividerFiles {
  count: number
  added: number
  removed: number
}

export interface WorkedDividerProps {
  duration: string
  files?: WorkedDividerFiles
  marker?: ReactNode
  open: boolean
  onToggle: () => void
}

function FilesSummary({ count, added, removed }: WorkedDividerFiles) {
  return (
    <span
      data-slot="worked-divider-files"
      className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums"
    >
      <span className="text-muted-foreground/70">{count === 1 ? '1 file' : `${count} files`}</span>
      <span className="text-emerald-500/80">+{added}</span>
      <span className="text-red-400/80">{`\u2212${removed}`}</span>
    </span>
  )
}

export function WorkedDivider({ duration, files, marker, open, onToggle }: WorkedDividerProps) {
  return (
    <button
      type="button"
      data-slot="worked-divider"
      aria-expanded={open}
      onClick={onToggle}
      className="group flex w-full flex-col gap-2 rounded-md pt-1 text-left text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex w-full items-center justify-between gap-3">
        <span className="flex shrink-0 items-center gap-1">
          <span>Worked for {duration}</span>
          <ChevronRightIcon className="size-3.5 transition-transform duration-150 group-aria-expanded:rotate-90 motion-reduce:transition-none" />
        </span>
        <span className="flex shrink-0 items-center gap-3">
          {files === undefined ? null : <FilesSummary {...files} />}
          {marker}
        </span>
      </span>
      <span className="h-px w-full bg-border" />
    </button>
  )
}
