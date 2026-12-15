import { useCallback, useRef, type MutableRefObject } from 'react'

import { selectedThread, type ThreadsState } from '../ui/threads-model'
import { projectMoveOf, reorderedProjects, type EProjectStep } from './project-reorder'
import type { SessionListing, SessionProject } from './session-groups'
import type { ArchiveScope } from './use-archived-sessions'

export type SessionProjectsPort = {
  listProjects(): Promise<readonly SessionProject[]>
  moveProject(input: {
    projectId: string
    beforeProjectId: string | null
  }): Promise<readonly SessionProject[]>
}

export type SessionProjectsControl = {
  projectsOf: () => readonly ArchiveScope[]
  handleProjectsShown: () => void
  moveProject: (step: EProjectStep) => void
  selectedProject: () => ArchiveScope | null
  projectNameOf: (projectId: string | null) => string | null
}

export function useSessionProjects(args: {
  held: MutableRefObject<readonly SessionProject[] | null>
  port: () => SessionProjectsPort | null | undefined
  state: () => ThreadsState
  listing: () => SessionListing | null
  rebuild: () => void
  onProblem: (reason: string) => void
}): SessionProjectsControl {
  const moveSequence = useRef(0)
  const argsRef = useRef(args)
  argsRef.current = args

  const putProjects = useCallback((projects: readonly SessionProject[]) => {
    args.held.current = projects
    if (!argsRef.current.state().loading) argsRef.current.rebuild()
  }, [])

  const projectsOf = useCallback(
    (): readonly ArchiveScope[] =>
      (args.held.current ?? []).map((project) => ({ id: project.id, name: project.name })),
    [],
  )

  const handleProjectsShown = useCallback(() => {
    const port = argsRef.current.port()
    if (port === null || port === undefined) return
    port.listProjects().then(putProjects, () => {
      argsRef.current.onProblem('could not list projects')
    })
  }, [putProjects])

  const moveProject = useCallback(
    (step: EProjectStep) => {
      const port = argsRef.current.port()
      const projects = args.held.current
      const shown = argsRef.current.listing()
      const current = argsRef.current.state()
      if (port === null || port === undefined || projects === null || shown === null) return
      if (current.query.trim().length > 0) return

      const row = selectedThread(current)
      const projectId = row === undefined ? null : (shown.projectOf.get(row.threadId) ?? null)
      if (projectId === null) return

      const move = projectMoveOf({
        projectIds: projects.map((project) => project.id),
        shownProjectIds: shown.shownProjectIds,
        projectId,
        step,
      })
      if (move === null) return

      const sequence = moveSequence.current + 1
      moveSequence.current = sequence
      const isLatest = (): boolean => moveSequence.current === sequence

      putProjects(reorderedProjects({ projects, move }))
      port.moveProject(move).then(
        (saved) => {
          if (isLatest()) putProjects(saved)
        },
        () => {
          if (!isLatest()) return
          putProjects(projects)
          argsRef.current.onProblem('could not move the project')
          port.listProjects().then(
            (listed) => {
              if (isLatest()) putProjects(listed)
            },
            () => undefined,
          )
        },
      )
    },
    [putProjects],
  )

  const selectedProject = useCallback((): ArchiveScope | null => {
    const row = selectedThread(argsRef.current.state())
    const projectId =
      row === undefined ? null : (argsRef.current.listing()?.projectOf.get(row.threadId) ?? null)
    if (projectId === null) return null
    const project = args.held.current?.find((entry) => entry.id === projectId)
    return project === undefined ? null : { id: project.id, name: project.name }
  }, [])

  const projectNameOf = useCallback((projectId: string | null): string | null => {
    if (projectId === null) return null
    return args.held.current?.find((project) => project.id === projectId)?.name ?? null
  }, [])

  return { projectsOf, handleProjectsShown, moveProject, selectedProject, projectNameOf }
}
