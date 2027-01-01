import React from 'react'

import { ListPanel } from '../ui/components/list-panel'
import { ArtifactsPanelView } from './artifacts-panel'
import { BacklogPanelView } from './backlog-panel'
import type { McpPanel } from './mcp-panel'
import type { SkillsPanel } from './skills-panel'
import type { ArtifactsPanel } from './use-artifacts-panel'
import type { BacklogPanel } from './use-backlog-panel'

const SKILL_HINTS = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'put it in the composer' },
  { key: 'esc', label: 'close' },
]

const MCP_HINTS = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'open' },
  { key: 'esc', label: 'close' },
]

export function PanelsScreen(props: {
  width: number
  skills: SkillsPanel
  mcp: McpPanel
  artifacts: ArtifactsPanel
  backlog: BacklogPanel
}): React.ReactNode {
  if (props.skills.panel.open) {
    return (
      <ListPanel
        title="skills"
        rows={props.skills.rows}
        index={props.skills.panel.index}
        width={props.width}
        empty="this session has no skills"
        hints={SKILL_HINTS}
        onPick={props.skills.handlePick}
      />
    )
  }

  if (props.artifacts.panel.open) {
    return <ArtifactsPanelView width={props.width} panel={props.artifacts} />
  }

  if (props.backlog.open) {
    return <BacklogPanelView width={props.width} panel={props.backlog} />
  }

  if (!props.mcp.panel.open) return null

  return (
    <ListPanel
      title="mcp"
      rows={props.mcp.rows}
      index={props.mcp.panel.index}
      width={props.width}
      empty="this session has no MCP servers"
      hints={MCP_HINTS}
      onPick={props.mcp.handlePick}
    />
  )
}
