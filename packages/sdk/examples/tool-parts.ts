import {
  EUnifiedDiffLine,
  isToolEvent,
  isToolPart,
  parseUnifiedDiff,
  toolGroupSummaryOf,
  toolTitleOf,
  type ToolEventOf,
  type ToolInputOf,
  type ToolPartOf,
} from '@byatlas/agent-sdk'

export const bashPartOf = (part: unknown): ToolPartOf<'bash'> | undefined =>
  isToolPart(part, 'bash') ? part : undefined

export const bashInputOf = (event: unknown): ToolInputOf<'bash'> | undefined =>
  isToolEvent(event, 'bash') && event.type === 'tool-called' ? event.input : undefined

export const bashResultOf = (event: unknown): ToolEventOf<'bash'> | undefined =>
  isToolEvent(event, 'bash') ? event : undefined

export const callLabelOf = (part: unknown): string => toolTitleOf(part)

export const callSummaryOf = (parts: readonly unknown[]): string => toolGroupSummaryOf(parts)

export const changeLinesOf = (diff: string): string[] =>
  parseUnifiedDiff(diff)
    .flatMap((hunk) => hunk.lines)
    .map((line) => {
      const marker =
        line.kind === EUnifiedDiffLine.Added
          ? '+'
          : line.kind === EUnifiedDiffLine.Removed
            ? '-'
            : ' '
      return `${marker}${line.text}`
    })
