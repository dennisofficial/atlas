import type { ReactNode } from 'react'
import { ChevronRightIcon } from 'lucide-react'

import { FilesChangedSummary, type FilesChanged } from './files-changed'

export type WorkedDividerFiles = FilesChanged

export interface WorkedDividerProps {
  duration: string
  files?: WorkedDividerFiles
  marker?: ReactNode
  open: boolean
  onToggle: () => void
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
          {files === undefined ? null : <FilesChangedSummary {...files} />}
          {marker}
        </span>
      </span>
      <span className="h-px w-full bg-border" />
    </button>
  )
}
