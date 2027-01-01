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
  '- on turns it on: pass timezone. jobs lists the jobs to create or change. A listed job that is new is created on; with enabled false only a custom job is created, paused. A listed job that exists stays on or paused unless you pass enabled, and keeps its time zone: timezone is for new jobs.',
  '- on without jobs: a project that never had a factory gets the jobs marked "starts on". A project that had one keeps its jobs and gets no new job, so a deleted job does not come back. Leave jobs out to turn it on again.',
  '- on also takes repositories and openWorkLimit.',
  '- off stops scheduled runs. It keeps the jobs and their history.',
  '- change sets repositories (policy for each) or openWorkLimit, null for no limit.',
  '- add_job adds one job: pass timezone and kind.',
].join(' ')
