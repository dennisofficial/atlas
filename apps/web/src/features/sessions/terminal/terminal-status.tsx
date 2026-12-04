'use client'

import { TriangleAlertIcon } from 'lucide-react'

import { type TerminalProblem, type TerminalTab, isLiveTab, shellStateOf } from './terminal-model'

export function TerminalProblemBar({ problem }: { problem: TerminalProblem }) {
  return (
    <div
      role="status"
      data-terminal-problem={problem.op}
      className="flex h-7 shrink-0 items-center gap-1.5 border-t border-border bg-muted/40 px-2 text-xs text-muted-foreground"
    >
      <TriangleAlertIcon className="size-3.5 shrink-0 text-warning" />
      <span className="min-w-0 flex-1 truncate" title={problem.message}>
        {problem.message}
      </span>
    </div>
  )
}

export function TerminalStatusBar(props: { tab: TerminalTab | undefined; count: number }) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-1.5 border-t border-border bg-muted/20 pr-2 pl-2">
      {props.tab === undefined ? (
        <span className="font-mono text-[10px] text-muted-foreground">no shell</span>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
          <span>{isLiveTab(props.tab) ? 'zsh' : 'shell'}</span>
          <span className="truncate">{shellStateOf(props.tab)}</span>
        </span>
      )}
      <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
        {props.count} {props.count === 1 ? 'terminal' : 'terminals'}
      </span>
    </div>
  )
}
