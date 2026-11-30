'use client'

import { InheritedLayersPreview, type InheritedLayer } from '../groups/inherited-layers-preview'
import { InstructionsPage } from '../settings/pages/instructions'

const DESCRIPTION =
  "Loaded into every thread of this project, after the personal and group instructions and before the repository's AGENTS.md files."

const PROJECT_INSTRUCTIONS = [
  '# atlas',
  '',
  'These instructions reach every thread of the atlas project.',
  '',
  '## How to apply',
  '',
  '- Read docs/architecture.md before you change anything structural.',
  '- Run bun test inside the package you touched.',
].join('\n')

const INHERITED_LAYERS: InheritedLayer[] = [
  {
    title: 'From personal settings',
    description: "Loaded first, in this order, before this project's text.",
    editHref: '/settings/instructions',
    items: [{ label: 'ATLAS.md', detail: 'Personal instructions, applied to every project' }],
  },
  {
    title: 'From Comp AI',
    description: "Loaded after the personal text, before this project's text.",
    editHref: '/groups/comp-ai/settings/instructions',
    items: [
      { label: 'ATLAS.md', detail: 'Group instructions, applied to every project in the group' },
    ],
  },
]

export function ProjectInstructionsPage() {
  return (
    <div className="flex flex-col gap-8">
      <InstructionsPage
        saved={PROJECT_INSTRUCTIONS}
        initial={PROJECT_INSTRUCTIONS}
        description={DESCRIPTION}
      />
      <InheritedLayersPreview layers={INHERITED_LAYERS} />
    </div>
  )
}
