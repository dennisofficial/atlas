import type { ToolView } from '@dltech/atlas-tool-view'
import type { DiffLine } from '@dltech/atlas-ui/ai/diff-viewer'

type Diff = NonNullable<ToolView['detail']['diff']>
type CoreLine = Diff['hunks'][number]['lines'][number]

const VIEWER_KIND: Record<CoreLine['kind'], DiffLine['kind']> = {
  context: 'context',
  added: 'add',
  removed: 'remove',
  elision: 'gap',
}

export function viewerLineOf(line: CoreLine): DiffLine {
  const kind = VIEWER_KIND[line.kind]
  if (kind === 'gap') {
    const elided = line.elided ?? 0
    return {
      kind,
      text: `${elided} unchanged ${elided === 1 ? 'line' : 'lines'}`,
    }
  }
  return {
    kind,
    text: line.text,
    ...(line.oldNumber === null ? {} : { oldNumber: line.oldNumber }),
    ...(line.newNumber === null ? {} : { newNumber: line.newNumber }),
  }
}

export function viewerLinesOf(diff: Diff): DiffLine[] {
  return diff.hunks.flatMap((hunk) => hunk.lines.map(viewerLineOf))
}
