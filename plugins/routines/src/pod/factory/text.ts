import { DATA_SOURCE_NAMES } from '@dltech/atlas-core'
import type { FactoryJob, FactoryView } from '@dltech/atlas-protocol'

const stateOf = ({ factory }: FactoryView): string => {
  if (factory === null) return 'not set up'
  return factory.enabled ? 'on' : 'off'
}

const repositoriesOf = ({ repositories }: FactoryView): string =>
  repositories.length === 0
    ? 'none'
    : repositories.map(({ repo, policy }) => `${repo} (${policy})`).join(', ')

const lastRunOf = ({ lastRun }: FactoryJob): string => {
  if (lastRun === null) return 'no run yet'
  const state = lastRun.state ?? lastRun.outcome
  const reason = lastRun.reason === null ? '' : ` (${lastRun.reason})`
  const session = lastRun.sessionId === null ? '' : ` in session ${lastRun.sessionId}`
  return `last run ${lastRun.at} ${state}${reason}${session}`
}

const jobOf = (job: FactoryJob): string => {
  const { routine, instructions, nextRunAt } = job
  const head = `${routine.routineId}  ${routine.jobKind ?? 'custom'}  ${routine.name}  ${routine.cron} in ${routine.timezone}  ${
    routine.enabled ? 'enabled' : 'paused'
  }  next ${nextRunAt ?? 'none'}  ${lastRunOf(job)}`
  return instructions === '' ? head : `${head}\n  Instructions: ${instructions}`
}

export const factoryTextOf = (view: FactoryView): string =>
  [
    `Software factory of ${view.projectName}: ${stateOf(view)}.`,
    `Repositories and merge policy: ${repositoriesOf(view)}.`,
    `Limit on open work: ${view.openWorkLimit ?? 'none'}.`,
    view.jobs.length === 0 ? 'No jobs.' : `Jobs:\n${view.jobs.map(jobOf).join('\n')}`,
    ...(view.shipped.length === 0
      ? []
      : [
          `Shipped lately:\n${view.shipped.map((item) => `#${item.number}  ${item.title}`).join('\n')}`,
        ]),
    ...(view.missingSources.length === 0
      ? []
      : [
          `Not connected: ${view.missingSources.map((source) => DATA_SOURCE_NAMES[source]).join(', ')}.`,
        ]),
  ].join('\n')
