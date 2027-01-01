'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
} from '#components/code-block'

const FOLLOW_SLACK_PX = 24

const isAtEnd = (element: HTMLElement): boolean =>
  element.scrollHeight - element.scrollTop - element.clientHeight <= FOLLOW_SLACK_PX

export type CommandScreenProps = {
  command: string
  output: string
  running?: boolean | undefined
  note?: ReactNode
  exitCode?: number | undefined
}

export function CommandScreen({
  command,
  output,
  running = false,
  note,
  exitCode,
}: CommandScreenProps) {
  const screen = useRef<HTMLPreElement | null>(null)
  const following = useRef(running)
  const failed = exitCode !== undefined && exitCode !== 0

  useLayoutEffect(() => {
    const element = screen.current
    if (element === null || !following.current) return
    element.scrollTop = element.scrollHeight
  }, [output, running, note, exitCode])

  const handleScroll = () => {
    if (screen.current !== null) following.current = isAtEnd(screen.current)
  }

  return (
    <CodeBlock size="sm" data-part="terminal" data-running={running || undefined}>
      <CodeBlockActions>
        <CodeBlockCopyButton value={command} title="Copy command" />
      </CodeBlockActions>
      <CodeBlockContent ref={screen} wrap onScroll={handleScroll} className="max-h-64">
        <span className="flex min-w-0 pr-7">
          <span aria-hidden className="shrink-0 text-success select-none">
            {'$ '}
          </span>
          <span data-slot="command" className="min-w-0 text-foreground">
            {command}
          </span>
        </span>
        {output === '' ? null : (
          <span data-slot="output" className="block min-w-0 text-muted-foreground">
            {output}
          </span>
        )}
        {note === undefined ? null : (
          <span data-slot="note" className="block text-muted-foreground italic">
            {note}
          </span>
        )}
        {failed ? (
          <span data-slot="exit-code" className="block text-destructive">
            Exit code {exitCode}
          </span>
        ) : null}
      </CodeBlockContent>
    </CodeBlock>
  )
}
