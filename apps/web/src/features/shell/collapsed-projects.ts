import { recallKeys, useRememberedKeys } from '@/lib/remembered-keys'

export const COLLAPSED_PROJECTS_KEY = 'atlas:collapsed-projects'

export function recallCollapsedProjects(): string[] {
  return recallKeys(COLLAPSED_PROJECTS_KEY)
}

export function useCollapsedProjects() {
  const collapsed = useRememberedKeys(COLLAPSED_PROJECTS_KEY)
  return {
    isOpen: (projectKey: string): boolean => !collapsed.has(projectKey),
    setOpen: (args: { projectKey: string; open: boolean }): void =>
      collapsed.set({ key: args.projectKey, present: !args.open }),
  }
}
