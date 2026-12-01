import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react'

import { ChangesPanel, type ChangesLayout, type ChangesPanelProps } from './changes-panel'

import { CHANGED_FILES, CHANGE_SCOPES } from './changes-panel.fixtures'

const meta = {
  title: 'AI/Changes Panel',
  component: ChangesPanel,
  args: { files: CHANGED_FILES, scopes: CHANGE_SCOPES, scope: 'all' },
  decorators: [
    (Story) => (
      <div className="h-[34rem] w-[26rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChangesPanel>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const FileExpanded: Story = {
  args: { defaultExpanded: ['packages/ui/src/ai/task-dock.tsx'] },
}

export const SingleFile: Story = {
  args: {
    files: CHANGED_FILES.slice(3, 4),
    defaultExpanded: ['packages/ui/src/styles/theme.css'],
  },
}

export const Tree: Story = { args: { layout: 'tree' } }

export const Flat: Story = { args: { layout: 'flat' } }

export const TreeFileExpanded: Story = {
  args: {
    layout: 'tree',
    defaultExpanded: ['packages/ui/src/ai/task-dock.tsx'],
  },
}

export const TreeFolderCollapsed: Story = {
  args: { layout: 'tree', collapsedFolders: ['packages/ui/src'] },
}

export const TreeHostDiffExpanded: Story = {
  args: {
    layout: 'tree',
    defaultExpanded: ['packages/ui/src/ai/task-dock.tsx'],
    renderDiff: (file) => (
      <p className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
        {file.path} is diffed by the host app.
      </p>
    ),
  },
}

export const NoChanges: Story = { args: { files: [] } }

export const ActionsHidden: Story = { args: { hideActions: true } }

export const CustomDiffBody: Story = {
  args: {
    defaultExpanded: ['packages/ui/src/ai/task-dock.tsx'],
    renderDiff: (file) => (
      <p className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
        {file.path} is diffed by the host app.
      </p>
    ),
  },
}

function SelectablePanel(args: ChangesPanelProps) {
  const [selectedPath, setSelectedPath] = useState('packages/ui/src/ai/task-dock.tsx')
  return <ChangesPanel {...args} selectedPath={selectedPath} onSelectFile={setSelectedPath} />
}

export const FileSelectedForHostViewer: Story = {
  args: { layout: 'tree' },
  render: (args) => <SelectablePanel {...args} />,
}

export const MetadataTree: Story = {
  args: { layout: 'tree', hideActions: true },
  render: (args) => <SelectablePanel {...args} />,
}

export const MetadataFlat: Story = {
  args: { layout: 'flat', hideActions: true },
  render: (args) => <SelectablePanel {...args} />,
}

function InteractivePanel(args: ChangesPanelProps) {
  const [scope, setScope] = useState(args.scope)
  const [layout, setLayout] = useState<ChangesLayout>('tree')
  return (
    <ChangesPanel
      {...args}
      scope={scope}
      onScopeChange={setScope}
      layout={layout}
      onLayoutChange={setLayout}
    />
  )
}

export const Interactive: Story = {
  render: (args) => <InteractivePanel {...args} />,
}
