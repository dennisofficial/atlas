import type { KeyEvent } from '@opentui/core'
import React, { useCallback, useRef } from 'react'

import type { Event, RecordEvent } from '@dltech/atlas-core'

import type { McpPanel } from './mcp-panel'
import { useMcpPanel } from './mcp-panel'
import { PanelsScreen } from './panels-screen'
import type { SessionApi } from './session-api'
import type { SkillsPanel } from './skills-panel'
import { useSkillsPanel } from './skills-panel'
import type { ArtifactsPanel } from './use-artifacts-panel'
import { useArtifactsPanel } from './use-artifacts-panel'
import { useBacklogPanel, type BacklogPanel, type BacklogSource } from './use-backlog-panel'

export type TranscriptPanels = {
  skills: SkillsPanel
  mcp: McpPanel
  artifacts: ArtifactsPanel
  backlog: BacklogPanel
  handleKey: (key: KeyEvent) => boolean
  render: (width: number) => React.ReactNode
}

export function useTranscriptPanels(args: {
  api: SessionApi
  backlog: BacklogSource
  views: Readonly<Record<string, unknown>>
  events: readonly (Event | RecordEvent)[]
  openUrl: (url: string) => void
  onProblem: (reason: string) => void
  onComplete: (name: string) => void
}): TranscriptPanels {
  const skills = useSkillsPanel({
    api: args.api,
    onProblem: args.onProblem,
    onComplete: args.onComplete,
  })
  const mcp = useMcpPanel({
    api: args.api,
    views: args.views,
    events: args.events,
    openUrl: args.openUrl,
    onProblem: args.onProblem,
  })
  const artifacts = useArtifactsPanel({
    api: args.api,
    openUrl: args.openUrl,
    onProblem: args.onProblem,
  })

  const backlog = useBacklogPanel({ api: args.api, source: args.backlog })

  const skillsKey = useRef(skills.handleKey)
  skillsKey.current = skills.handleKey
  const mcpKey = useRef(mcp.handleKey)
  mcpKey.current = mcp.handleKey
  const artifactsKey = useRef(artifacts.handleKey)
  artifactsKey.current = artifacts.handleKey
  const backlogKey = useRef(backlog.handleKey)
  backlogKey.current = backlog.handleKey

  const handleKey = useCallback(
    (key: KeyEvent): boolean =>
      skillsKey.current(key) ||
      mcpKey.current(key) ||
      artifactsKey.current(key) ||
      backlogKey.current(key),
    [],
  )

  const render = useCallback(
    (width: number) => (
      <PanelsScreen
        width={width}
        skills={skills}
        mcp={mcp}
        artifacts={artifacts}
        backlog={backlog}
      />
    ),
    [artifacts, backlog, mcp, skills],
  )

  return { skills, mcp, artifacts, backlog, handleKey, render }
}
