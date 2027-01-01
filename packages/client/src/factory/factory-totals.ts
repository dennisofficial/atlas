import type { FactoryListOutput } from '@dltech/atlas-protocol'

type Decision = FactoryListOutput['decisions'][number]

export type FactoryDecisions = {
  entries: readonly Decision[]
  total: number
  partial: string | null
}

export const factoryOldestDecisionsWordsOf = (args: {
  shown: number
  total: number
}): string | null =>
  args.shown < args.total
    ? `Showing the oldest ${args.shown} of ${args.total}. Answer some to see the rest.`
    : null

const NONE_LOADED =
  'Older decisions of other projects load first. Answer some under All factories to see these.'

const unloadedOfJobWordsOf = (count: number): string =>
  count === 1
    ? '1 more decision of this project is not loaded. It can be of this job.'
    : `${count} more decisions of this project are not loaded. Some can be of this job.`

export const factoryDecisionsOf = ({
  list,
  projectId,
  routineId,
}: {
  list: FactoryListOutput
  projectId: string
  routineId?: string | undefined
}): FactoryDecisions => {
  const ofProject = list.decisions.filter((entry) => entry.projectId === projectId)
  const summary = list.projects.find((entry) => entry.projectId === projectId)
  const waiting = Math.max(summary?.decisions ?? 0, ofProject.length)
  const unloaded = waiting - ofProject.length
  if (routineId !== undefined) {
    const entries = ofProject.filter((entry) => entry.routineId === routineId)
    const partial = unloaded > 0 ? unloadedOfJobWordsOf(unloaded) : null
    return { entries, total: entries.length, partial }
  }
  const partial =
    ofProject.length === 0 && waiting > 0
      ? NONE_LOADED
      : factoryOldestDecisionsWordsOf({ shown: ofProject.length, total: waiting })
  return { entries: ofProject, total: waiting, partial }
}

export const factoryShippedPartialOf = (args: { shown: number; total: number }): string | null =>
  args.shown < args.total ? `These are the latest ${args.shown} of ${args.total}.` : null

export const factoryJobShippedPartialOf = (args: {
  loaded: number
  total: number
}): string | null =>
  args.loaded < args.total
    ? `Only the latest ${args.loaded} of the ${args.total} shipped items of this project are loaded.`
    : null
