import { EJobKind } from './kind'

export enum EDataSource {
  Posthog = 'posthog',
  Planetscale = 'planetscale',
}

export const DATA_SOURCE_NAMES: Readonly<Record<EDataSource, string>> = {
  [EDataSource.Posthog]: 'PostHog',
  [EDataSource.Planetscale]: 'PlanetScale',
}

export type JobTemplate = {
  kind: EJobKind
  name: string
  description: string
  dataSource: EDataSource | null
  cron: string
  startsOn: boolean
}

export const JOB_TEMPLATES: readonly JobTemplate[] = [
  {
    kind: EJobKind.TestHealth,
    name: 'Test health',
    description: 'Fix flaky tests and slow CI checks.',
    dataSource: null,
    cron: '0 7 * * *',
    startsOn: true,
  },
  {
    kind: EJobKind.Dependencies,
    name: 'Dependencies',
    description: 'Update outdated and vulnerable packages.',
    dataSource: null,
    cron: '0 8 * * *',
    startsOn: true,
  },
  {
    kind: EJobKind.Simplify,
    name: 'Simplify',
    description: 'Remove dead code and repeated logic.',
    dataSource: null,
    cron: '0 9 * * 1-5',
    startsOn: true,
  },
  {
    kind: EJobKind.Docs,
    name: 'Docs',
    description: 'Keep guides and examples up to date.',
    dataSource: null,
    cron: '0 10 * * 1',
    startsOn: false,
  },
  {
    kind: EJobKind.ProductionErrors,
    name: 'Production errors',
    description: 'Investigate new errors in production.',
    dataSource: EDataSource.Posthog,
    cron: '0 6 * * *',
    startsOn: false,
  },
  {
    kind: EJobKind.Database,
    name: 'Database',
    description: 'Find slow queries and missing indexes.',
    dataSource: EDataSource.Planetscale,
    cron: '0 11 * * 1',
    startsOn: false,
  },
  {
    kind: EJobKind.Speed,
    name: 'Speed',
    description: 'Find and fix performance regressions.',
    dataSource: null,
    cron: '0 12 * * 1',
    startsOn: false,
  },
]

export const jobTemplateOf = (kind: EJobKind): JobTemplate | undefined =>
  JOB_TEMPLATES.find((template) => template.kind === kind)

const lettersOf = (name: string): string => name.toLowerCase().replaceAll(/[^a-z]/g, '')

export const missingDataSourcesOf = (accessNames: readonly string[]): EDataSource[] => {
  const names = accessNames.map(lettersOf)
  return Object.values(EDataSource).filter((source) => !names.some((name) => name.includes(source)))
}
