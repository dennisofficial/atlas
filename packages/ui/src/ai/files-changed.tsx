export interface FilesChanged {
  count: number
  added: number
  removed: number
}

export function FilesChangedSummary({ count, added, removed }: FilesChanged) {
  return (
    <span
      data-slot="files-changed"
      className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums"
    >
      <span className="text-muted-foreground/70">{count === 1 ? '1 file' : `${count} files`}</span>
      <span className="text-emerald-500/80">+{added}</span>
      <span className="text-red-400/80">{`\u2212${removed}`}</span>
    </span>
  )
}
