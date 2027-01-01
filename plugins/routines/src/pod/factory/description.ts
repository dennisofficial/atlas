import { JOB_TEMPLATES } from '@dltech/atlas-core'

const templateLines = JOB_TEMPLATES.map(
  ({ kind, cron, startsOn, dataSource }) =>
    `${kind} ("${cron}"${startsOn ? ', starts on' : ''}${dataSource === null ? '' : `, needs ${dataSource}`})`,
).join(', ')

export const FACTORY_DESCRIPTION = [
  "Read and change this project's software factory: scheduled maintenance jobs that ship small pull requests. No other project is reachable.",
  'Each job is a routine, so change, run or delete one job with the `routine` tool.',
  `Job kinds with their default schedule: ${templateLines}, and custom (needs name, instructions and cron).`,
  'instructions are added to what a run of the job is told. Merge policy per repository is manual (the operator merges) or when-green.',
  '- read shows whether it is on, the merge policies, the limit on open work, the jobs and what is not connected.',
  '- on turns it on: pass timezone and jobs, the jobs to create or resume. Pass jobs [] to turn it on again and keep the jobs as they are. repositories and openWorkLimit are optional.',
  '- off stops scheduled runs. It keeps the jobs and their history.',
  '- change sets repositories (policy for each) or openWorkLimit, null for no limit.',
  '- add_job adds one job: pass timezone and kind.',
].join(' ')
