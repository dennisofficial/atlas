export type FactoryConfirm = { title: string; description: string; confirmLabel: string }

export const FACTORY_TURN_OFF_CONFIRM: FactoryConfirm = {
  title: 'Turn off the factory?',
  description:
    'Scheduled runs stop. The jobs, their folders, backlogs and KPIs stay, and Run now still works.',
  confirmLabel: 'Turn off',
}

export const factoryJobRemoveConfirmOf = (name: string): FactoryConfirm => ({
  title: `Remove ${name}?`,
  description:
    'This deletes the job, its schedule, its run history and its KPIs. Its backlog items stay in the project, and its sessions and pull requests stay.',
  confirmLabel: 'Remove job',
})
