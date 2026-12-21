'use client'

import type { ToolView } from '@dltech/atlas-tool-view'
import { CodeBlock, CodeBlockContent } from '@dltech/atlas-ui/components/code-block'

export type ToolOutputProps = {
  view: ToolView
  text?: string | undefined
  wrap?: boolean | undefined
}

export function ToolOutput({ view, text, wrap = true }: ToolOutputProps) {
  const value = text ?? view.detail.lines.join('\n')
  if (value.length === 0) return null
  return (
    <CodeBlock size="sm" data-part="output">
      <CodeBlockContent wrap={wrap} className="max-h-64">
        {value}
      </CodeBlockContent>
    </CodeBlock>
  )
}
