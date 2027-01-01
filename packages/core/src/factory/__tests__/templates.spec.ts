import { describe, expect, it } from 'bun:test'

import {
  EDataSource,
  EJobKind,
  JOB_TEMPLATES,
  jobKindOf,
  jobTemplateOf,
  missingDataSourcesOf,
} from '..'

describe('the job templates', () => {
  it('are the seven of the design, in its order', () => {
    expect(JOB_TEMPLATES.map((template) => template.name)).toEqual([
      'Test health',
      'Dependencies',
      'Simplify',
      'Docs',
      'Production errors',
      'Database',
      'Speed',
    ])
  })

  it('start three on and four off', () => {
    const on = JOB_TEMPLATES.filter((template) => template.startsOn).map(
      (template) => template.kind,
    )

    expect(on).toEqual([EJobKind.TestHealth, EJobKind.Dependencies, EJobKind.Simplify])
  })

  it('name a data source only where a job cannot work without one', () => {
    const sources = JOB_TEMPLATES.flatMap((template) =>
      template.dataSource === null ? [] : [[template.kind, template.dataSource]],
    )

    expect(sources).toEqual([
      [EJobKind.ProductionErrors, EDataSource.Posthog],
      [EJobKind.Database, EDataSource.Planetscale],
    ])
  })

  it('have no template for a custom job', () => {
    expect(jobTemplateOf(EJobKind.Custom)).toBeUndefined()
    expect(jobTemplateOf(EJobKind.Docs)?.name).toBe('Docs')
  })

  it('read a kind from a newer version as custom, and none as none', () => {
    expect(jobKindOf(null)).toBeNull()
    expect(jobKindOf('speed')).toBe(EJobKind.Speed)
    expect(jobKindOf('accessibility')).toBe(EJobKind.Custom)
  })
})

describe('the data sources of a project', () => {
  it('are all missing without a grant or secret', () => {
    expect(missingDataSourcesOf([])).toEqual([EDataSource.Posthog, EDataSource.Planetscale])
  })

  it('are found by the name of a grant or secret, in any case and spelling', () => {
    expect(missingDataSourcesOf(['PostHog EU', 'PLANETSCALE_SERVICE_TOKEN'])).toEqual([])
    expect(missingDataSourcesOf(['POSTHOG_PERSONAL_API_KEY', 'Render'])).toEqual([
      EDataSource.Planetscale,
    ])
    expect(missingDataSourcesOf(['Planet Scale'])).toEqual([EDataSource.Posthog])
  })
})
