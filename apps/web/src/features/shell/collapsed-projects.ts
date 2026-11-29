import { useLayoutEffect, useState } from 'react'
import { z } from 'zod'

export const COLLAPSED_PROJECTS_KEY = 'atlas:collapsed-projects'

const collapsedProjectsSchema = z.array(z.string())

export function recallCollapsedProjects(): string[] {
  try {
    const raw = window.localStorage.getItem(COLLAPSED_PROJECTS_KEY)
    if (raw === null) return []
    const parsed = collapsedProjectsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

function rememberCollapsedProjects(projectKeys: readonly string[]): void {
  try {
    window.localStorage.setItem(COLLAPSED_PROJECTS_KEY, JSON.stringify(projectKeys))
  } catch {}
}

export function useCollapsedProjects() {
  const [collapsed, setCollapsed] = useState<readonly string[]>([])
  useLayoutEffect(() => setCollapsed(recallCollapsedProjects()), [])

  const isOpen = (projectKey: string): boolean => !collapsed.includes(projectKey)

  const setOpen = (args: { projectKey: string; open: boolean }): void => {
    const others = collapsed.filter((key) => key !== args.projectKey)
    const next = args.open ? others : [...others, args.projectKey]
    setCollapsed(next)
    rememberCollapsedProjects(next)
  }

  return { isOpen, setOpen }
}
