import { useMemo, useState, type CSSProperties } from 'react'

import { ESessionStatus } from '@dltech/atlas-core'
import {
  Sidebar,
  SidebarContent,
  SidebarProvider,
  SidebarTrigger,
} from '@dltech/atlas-ui/components/sidebar'
import type { SessionSummary } from '@dltech/atlas-protocol'
import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

import { reorderedProjects } from './project-reorder'
import { mergeSessions } from './session-rows'
import { EAppNav } from './shell-types'
import { ShellTopBar } from './shell-top-bar'
import { emptyRepoTrackingIndex } from '@dltech/atlas-session-details'
import { ThreadList } from './shell-thread-list'
import { ThreadActionsContext } from './thread-actions-context'

const stamp = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000).toISOString()

const projectOf = (args: { id: string; name: string; photoUrl?: string }): Project => ({
  id: args.id,
  name: args.name,
  repo: null,
  baseBranch: null,
  additionalRepos: [],
  groupId: null,
  description: '',
  photoUrl: args.photoUrl ?? null,
  createdAt: stamp(10_000),
  updatedAt: stamp(10_000),
})

const PROJECTS = [
  projectOf({ id: 'p-web', name: 'comp-v2', photoUrl: 'https://github.com/vercel.png?size=80' }),
  projectOf({ id: 'p-crm', name: 'rs-crm-app', photoUrl: 'https://github.com/github.png?size=80' }),
  projectOf({ id: 'p-ortho', name: 'ortho-backend-v3' }),
  projectOf({ id: 'p-empty', name: 'hidden-empty' }),
]

const summaryOf = (args: {
  id: string
  projectId: string | null
  title: string
  unread?: boolean
  spawnedBy?: string
}): SessionSummary => ({
  sessionId: args.id,
  projectId: args.projectId,
  title: args.title,
  naming: false,
  mainThreadId: args.id,
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: stamp(60),
  updatedAt: stamp(5),
  archivedAt: null,
  status: { state: ESessionStatus.Idle },
  lastAssistantSeq: 4,
  readSeq: args.unread ? 2 : 4,
  primaryBranch: 'main',
  ...(args.spawnedBy === undefined ? {} : { spawnedBy: args.spawnedBy }),
})

const SESSIONS = [
  summaryOf({ id: 's1', projectId: 'p-web', title: 'Fable usage review', unread: true }),
  summaryOf({ id: 's2', projectId: 'p-web', title: 'Billing page', unread: true }),
  summaryOf({ id: 's3', projectId: 'p-crm', title: 'CRM workflow discovery' }),
  summaryOf({
    id: 's4',
    projectId: 'p-crm',
    title: 'Office web jobs',
    spawnedBy: 's3',
    unread: true,
  }),
  summaryOf({ id: 's5', projectId: 'p-ortho', title: 'Staging sign-in options' }),
  summaryOf({ id: 's6', projectId: 'p-ortho', title: 'Clinic time zone', unread: true }),
  summaryOf({ id: 's7', projectId: null, title: 'Loose thread' }),
]

function ProjectGroupsSidebar({ desktopWidth = '18rem' }: { desktopWidth?: string }) {
  const [projects, setProjects] = useState(PROJECTS)
  const entries = useMemo(
    () =>
      mergeSessions({
        entries: [
          ...projects.map((project) => ({ project, sessions: [] })),
          { project: null, sessions: [] },
        ],
        sessions: SESSIONS,
      }),
    [projects],
  )
  const handleMoveProject = (move: ProjectMove) =>
    setProjects((current) => reorderedProjects({ projects: current, move }))
  return (
    <ThreadActionsContext.Provider value={{ onToggleArchive: () => {} }}>
      <SidebarProvider style={{ '--sidebar-width': desktopWidth } as CSSProperties}>
        <div className="flex min-h-svh w-full bg-background">
          <Sidebar collapsible="icon">
            <ShellTopBar nav={EAppNav.Threads} onSearch={() => {}} />
            <SidebarContent>
              <ThreadList
                entries={entries}
                activeThreadId="s5"
                onMoveProject={handleMoveProject}
                tracking={emptyRepoTrackingIndex}
              />
            </SidebarContent>
          </Sidebar>
          <main className="flex flex-1 flex-col gap-4 p-8 text-sm text-muted-foreground">
            <SidebarTrigger />
            Order: {projects.map((project) => project.name).join(', ')}
          </main>
        </div>
      </SidebarProvider>
    </ThreadActionsContext.Provider>
  )
}

export default {
  title: 'App/Project Groups',
  component: ProjectGroupsSidebar,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
}

export const Desktop = { args: { desktopWidth: '18rem' } }
