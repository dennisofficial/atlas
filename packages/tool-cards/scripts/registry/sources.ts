import { join } from 'node:path'

export type FileType = 'registry:ui' | 'registry:lib'

export type Owned = {
  item: string
  target: string
  type: FileType
}

export type ItemDef = {
  name: string
  title: string
  description: string
  type: 'registry:ui'
  entries: readonly string[]
}

export const repoRoot = join(import.meta.dir, '../../../..')
export const uiRoot = join(repoRoot, 'packages/ui/src')
export const packageRoot = join(repoRoot, 'packages/tool-cards/src')

export const SDK_FLOOR = '0.33.1'

export const STOCK_COMPONENTS = [
  'button',
  'code-block',
  'collapsible',
  'item',
  'kbd',
  'trace',
] as const

export const HIGHLIGHTER_ITEM = 'use-highlighted-code'

const file = (path: string): string => join(uiRoot, path)
const source = (path: string): string => join(packageRoot, path)

const ownedEntries: ReadonlyArray<readonly [string, Owned]> = [
  [
    source('tool-call-card.tsx'),
    { item: 'tool-call', target: 'components/atlas/tool-call.tsx', type: 'registry:ui' },
  ],
  [
    source('tool-call-line.tsx'),
    { item: 'tool-call', target: 'components/atlas/tool-call-line.tsx', type: 'registry:ui' },
  ],
  [
    source('call-line.tsx'),
    { item: 'tool-call', target: 'components/atlas/call-line.tsx', type: 'registry:ui' },
  ],
  [
    source('call-kind.ts'),
    { item: 'tool-call', target: 'lib/atlas/call-kind.ts', type: 'registry:lib' },
  ],
  [
    source('tool-group-card.tsx'),
    { item: 'tool-group', target: 'components/atlas/tool-group.tsx', type: 'registry:ui' },
  ],
  [
    source('tool-diff.tsx'),
    { item: 'tool-diff', target: 'components/atlas/tool-diff.tsx', type: 'registry:ui' },
  ],
  [
    source('diff-lines.ts'),
    { item: 'tool-diff', target: 'lib/atlas/diff-lines.ts', type: 'registry:lib' },
  ],
  [
    source('tool-output.tsx'),
    { item: 'tool-output', target: 'components/atlas/tool-output.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/internal/step-plain.tsx'),
    { item: 'step', target: 'components/atlas/step.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/internal/step-line.tsx'),
    { item: 'step', target: 'components/atlas/step-line.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/internal/kinds.tsx'),
    { item: 'tool-call', target: 'components/atlas/kinds.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/confirmation.tsx'),
    { item: 'confirmation', target: 'components/atlas/confirmation.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/work-summary.tsx'),
    { item: 'tool-group', target: 'components/atlas/work-summary.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/diff-viewer.tsx'),
    { item: 'diff-viewer', target: 'components/atlas/diff-viewer.tsx', type: 'registry:ui' },
  ],
  [
    file('ai/internal/diff-highlight.ts'),
    { item: 'diff-viewer', target: 'components/atlas/diff-highlight.ts', type: 'registry:ui' },
  ],
  [
    file('lib/diff-sides.ts'),
    { item: 'diff-viewer', target: 'lib/atlas/diff-sides.ts', type: 'registry:lib' },
  ],
  [
    file('lib/language-of-path.ts'),
    { item: 'diff-viewer', target: 'lib/atlas/language-of-path.ts', type: 'registry:lib' },
  ],
]

export const owned = new Map<string, Owned>(ownedEntries)

export const items: readonly ItemDef[] = [
  {
    name: 'tool-call',
    title: 'Tool call card',
    description:
      'One styled tool-call row, with running, done, failed, denied and approval states.',
    type: 'registry:ui',
    entries: [source('tool-call-card.tsx'), source('tool-call-line.tsx')],
  },
  {
    name: 'tool-group',
    title: 'Tool group card',
    description: 'A rounded work summary that holds a run of tool-call cards and reasoning.',
    type: 'registry:ui',
    entries: [source('tool-group-card.tsx')],
  },
  {
    name: 'tool-diff',
    title: 'Tool diff',
    description: 'The edit body of a tool call: a highlighted inline diff.',
    type: 'registry:ui',
    entries: [source('tool-diff.tsx')],
  },
  {
    name: 'tool-output',
    title: 'Tool output',
    description: 'The output body of a tool call in a code block.',
    type: 'registry:ui',
    entries: [source('tool-output.tsx')],
  },
  {
    name: 'step',
    title: 'Step',
    description: 'A collapsible step line built on the stock trace.',
    type: 'registry:ui',
    entries: [file('ai/internal/step-plain.tsx')],
  },
  {
    name: 'confirmation',
    title: 'Confirmation',
    description: 'An approval card with Approve and Deny actions.',
    type: 'registry:ui',
    entries: [file('ai/confirmation.tsx')],
  },
  {
    name: 'diff-viewer',
    title: 'Diff viewer',
    description: 'An inline or split diff with shiki highlighting.',
    type: 'registry:ui',
    entries: [file('ai/diff-viewer.tsx')],
  },
]

export const itemOrder = [...items.map((item) => item.name), 'atlas-theme']
