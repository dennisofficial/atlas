import { homedir } from 'node:os'

import { RGBA } from '@opentui/core'
import React from 'react'

import { useAppearance } from '../hooks/use-appearance'
import { collapseHome, compactPath } from '../paths'
import { theme } from '../theme'
import type { ServiceRow } from '../services-model'
import type { ShellSnapshot } from '../shells-model'
import type { McpTaskView } from '../mcp-tasks-model'

import type { SidebarModel } from '../../store'
import type { SidebarCrewFold } from '../../store/subagent-row'
import { BackPill } from './back-pill'
import { SIDEBAR_GUTTER, SIDEBAR_PADDING, sidebarCells } from './sidebar/cells'
import { ESidebarPlace } from '../sidebar-section'
import { CloudSection } from './sidebar/cloud'
import { ContainerSection } from './sidebar/container'
import { ContextSection, type ContextSectionProps } from './sidebar/context'
import { ContributedSections } from './sidebar/contributed'
import { SubagentsSection, TeammatesSection } from './sidebar/crew'
import { HeadSection } from './sidebar/head'
import type { NamingState } from './naming-line'
import { ServicesSection } from './sidebar/services'
import { ShellsSection } from './sidebar/shells'
import { McpTasksSection } from './sidebar/mcp-tasks'
import { TodoSection } from './sidebar/todo'
import { useRelaxedThumb } from '../scrollbar-thumb'

const CONTAINER_MOUNTS = new Set(['/workspace', '/app', '/repo', '/src'])

const rootLabel = (args: { root: string; repoName?: string | undefined }): string => {
  if (args.repoName !== undefined && CONTAINER_MOUNTS.has(args.root)) return args.repoName
  return collapseHome({ cwd: args.root, home: homedir() })
}

const worktreeLabel = (args: { worktree: string; root: string }): string =>
  args.worktree.startsWith(`${args.root}/`)
    ? args.worktree.slice(args.root.length + 1)
    : collapseHome({ cwd: args.worktree, home: homedir() })

function SidebarFooter(props: {
  root: string
  worktree: string | null
  version: string
  cells: number
  repoName?: string | undefined
}): React.ReactNode {
  const where = rootLabel({ root: props.root, repoName: props.repoName })

  return (
    <box flexDirection="column" flexShrink={0} paddingTop={1} paddingRight={SIDEBAR_GUTTER}>
      <text fg={theme.dim}>{compactPath({ path: where, cells: props.cells })}</text>
      {props.worktree === null ? null : (
        <text fg={theme.meta}>
          {compactPath({
            path: worktreeLabel({ worktree: props.worktree, root: props.root }),
            cells: props.cells,
          })}
        </text>
      )}
      <box flexDirection="row" justifyContent="space-between">
        <text>
          <span fg={theme.accent}>● </span>
          <span fg={theme.hover}>atlas</span>
        </text>
        <text fg={theme.dim}>{props.version}</text>
      </box>
    </box>
  )
}

const SCRIM = RGBA.fromInts(0, 0, 0, 70)

/**
 * The scrim is the floating sidebar's sibling rather than its parent so that folding and unfolding
 * never re-parents the panel, which would remount the scrollbox and lose where it was scrolled to.
 */
function Scrim(): React.ReactNode {
  return (
    <box
      position="absolute"
      zIndex={19}
      top={0}
      bottom={0}
      left={0}
      right={0}
      backgroundColor={SCRIM}
    />
  )
}

/**
 * Every positioning prop is passed on every render rather than spread in only while floating:
 * OpenTUI's reconciler applies the props an element carries and leaves a prop that disappeared
 * from it at its last value, so a sidebar that stopped floating would stay out of the flow and
 * the transcript would keep the whole terminal and draw underneath it.
 */
function DerivedSidebar(props: {
  width: number
  model: SidebarModel
  root: string
  worktree: string | null
  version: string
  repoName?: string | undefined
  overlay?: boolean
  accented?: boolean
  shells?: readonly ShellSnapshot[]
  shellNow?: number
  shellFold?: SidebarCrewFold
  services?: readonly ServiceRow[]
  serviceNow?: number
  serviceFold?: SidebarCrewFold
  tasks?: readonly McpTaskView[]
  taskNow?: number
  onStopTask?: (taskId: string) => void
  onOpenShell?: (shellId: string) => void
  onOpenService?: (key: string) => void
  context?: Omit<ContextSectionProps, 'cells'>
  onSelectSubagent?: (agentId: string) => void
  onOpenTeammate?: (id: string) => void
  naming?: NamingState | null | undefined
  back?: { label: string; onBack: () => void } | undefined
}): React.ReactNode {
  useAppearance()
  const { model } = props
  const cells = sidebarCells({ width: props.width })
  const floating = props.overlay === true
  const attachThumb = useRelaxedThumb()

  return (
    <>
      {floating ? <Scrim /> : null}
      <box
        flexDirection="column"
        flexShrink={0}
        width={props.width}
        backgroundColor={theme.panelBg}
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={SIDEBAR_PADDING}
        position={floating ? 'absolute' : 'relative'}
        zIndex={floating ? 20 : 0}
        top={0}
        bottom={0}
        right={0}
      >
        <scrollbox
          ref={attachThumb}
          flexGrow={1}
          flexShrink={1}
          flexBasis={0}
          focusable={false}
          contentOptions={{ paddingRight: SIDEBAR_PADDING }}
        >
          <box flexDirection="column" flexShrink={0} gap={1}>
            {props.back === undefined ? null : (
              <BackPill label={props.back.label} onBack={props.back.onBack} cells={cells} />
            )}
            <HeadSection
              model={model}
              cells={cells}
              naming={props.naming}
              {...(props.accented === undefined ? {} : { accented: props.accented })}
            />
            {model.container === undefined ? null : (
              <ContainerSection container={model.container} cells={cells} />
            )}
            {model.cloud === undefined ? null : <CloudSection cloud={model.cloud} cells={cells} />}
            <ContributedSections
              sections={model.sections ?? []}
              place={ESidebarPlace.Facts}
              cells={cells}
            />
            {props.context === undefined ? null : (
              <ContextSection {...props.context} cells={cells} />
            )}
            <ShellsSection
              shells={props.shells ?? []}
              now={props.shellNow ?? Date.now()}
              cells={cells}
              fold={props.shellFold}
              {...(props.onOpenShell === undefined ? {} : { onOpen: props.onOpenShell })}
            />
            <McpTasksSection
              rows={props.tasks ?? []}
              now={props.taskNow ?? Date.now()}
              cells={cells}
              onStop={props.onStopTask}
            />
            <ServicesSection
              rows={props.services ?? []}
              now={props.serviceNow ?? Date.now()}
              cells={cells}
              fold={props.serviceFold}
              {...(props.onOpenService === undefined ? {} : { onOpen: props.onOpenService })}
            />
            <TodoSection tasks={model.todo ?? []} cells={cells} />
            <SubagentsSection
              subagents={model.subagents ?? []}
              cells={cells}
              standings={model.crewStandings}
              {...(props.onSelectSubagent === undefined ? {} : { onOpen: props.onSelectSubagent })}
            />
            <TeammatesSection
              teammates={model.teammates ?? []}
              cells={cells}
              {...(props.onOpenTeammate === undefined ? {} : { onOpen: props.onOpenTeammate })}
            />
            <ContributedSections
              sections={model.sections ?? []}
              place={ESidebarPlace.Panels}
              cells={cells}
            />
          </box>
        </scrollbox>
        <SidebarFooter
          root={props.root}
          worktree={props.worktree}
          version={props.version}
          cells={cells}
          repoName={props.repoName}
        />
      </box>
    </>
  )
}

export const Sidebar = React.memo(DerivedSidebar)
