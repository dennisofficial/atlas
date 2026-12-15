'use client'

import { CircleCheckIcon, CircleXIcon, LoaderCircleIcon, TerminalIcon } from 'lucide-react'

export enum EShellRowTone {
  Running = 'running',
  Done = 'done',
  Failed = 'failed',
}

export interface ShellRowProps {
  title: string
  tone: EShellRowTone
  elapsed: string
  detail?: string | undefined
}

function StateIcon({ tone }: { tone: EShellRowTone }) {
  if (tone === EShellRowTone.Running) {
    return <LoaderCircleIcon className="animate-spin text-muted-foreground" />
  }
  if (tone === EShellRowTone.Failed) return <CircleXIcon className="text-destructive" />
  return <CircleCheckIcon className="text-success" />
}

export function ShellRow({ title, tone, elapsed, detail }: ShellRowProps) {
  return (
    <div className="flex w-full flex-col gap-0.5 rounded-md px-1 py-1">
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-4">
          <StateIcon tone={tone} />
        </span>
        <span className="min-w-0 truncate text-sm text-foreground">{title}</span>
        <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground/70 [&_svg]:size-3.5">
          <TerminalIcon aria-hidden />
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 pl-2 text-xs tabular-nums text-muted-foreground">
          <span>{elapsed}</span>
        </span>
      </span>
      {detail === undefined ? null : (
        <span className="block truncate pl-6 text-xs text-muted-foreground">{detail}</span>
      )}
    </div>
  )
}
