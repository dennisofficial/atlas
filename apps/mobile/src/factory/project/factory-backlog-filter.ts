import { ALL_ROUTINES, NO_ROUTINE, routineFilterOf } from '@dltech/atlas-client/backlog'

export type TFactoryBacklogJob = { routineId: string; name: string }

export const factoryBacklogChoicesOf = (
  jobs: readonly TFactoryBacklogJob[],
): readonly { value: string; label: string }[] => [
  { value: ALL_ROUTINES, label: 'All jobs' },
  ...jobs.map(({ routineId, name }) => ({ value: routineId, label: name })),
  { value: NO_ROUTINE, label: 'No job' },
]

export const factoryBacklogFilterOf = ({
  choice,
  jobs,
}: {
  choice: string
  jobs: readonly TFactoryBacklogJob[]
}): { routineId: string | null | undefined; name: string | undefined } => {
  const routineId = routineFilterOf(choice)
  if (routineId === null) return { routineId, name: 'items without a job' }
  const job = jobs.find((entry) => entry.routineId === routineId)
  return job === undefined
    ? { routineId: undefined, name: undefined }
    : { routineId: job.routineId, name: job.name }
}
