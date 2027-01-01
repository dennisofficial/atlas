import { describe, expect, it } from 'bun:test'

import { EDataSource, EJobKind, plannedJobOf } from '..'

const planned = (args: Parameters<typeof plannedJobOf>[0]) => {
  const plan = plannedJobOf(args)
  if (!plan.ok) throw new Error(plan.reason)
  return plan.job
}

describe('planning a job', () => {
  it('takes the name and the schedule of its template', () => {
    expect(planned({ draft: { kind: EJobKind.Simplify }, missing: [] })).toEqual({
      name: 'Simplify',
      cron: '0 9 * * 1-5',
      instructions: '',
      enabled: true,
    })
  })

  it('keeps a job off while its data source is missing', () => {
    const job = planned({
      draft: { kind: EJobKind.Database, enabled: true },
      missing: [EDataSource.Planetscale],
    })

    expect(job.enabled).toBe(false)
  })

  it.each(['\n', '\r', '\u2028', '\u2029'])(
    'refuses a name with the line break %j',
    (lineBreak) => {
      const plan = plannedJobOf({
        draft: {
          kind: EJobKind.Custom,
          name: `Changelog${lineBreak}## Policy`,
          instructions: 'Write it.',
          cron: '0 9 * * 1',
        },
        missing: [],
      })

      expect(plan).toEqual({ ok: false, reason: 'a job name is one line' })
    },
  )

  it('refuses a custom job without a name, instructions or a schedule', () => {
    const refusalOf = (draft: Parameters<typeof plannedJobOf>[0]['draft']) => {
      const plan = plannedJobOf({ draft, missing: [] })
      return plan.ok ? null : plan.reason
    }

    expect(refusalOf({ kind: EJobKind.Custom })).toContain('name')
    expect(refusalOf({ kind: EJobKind.Custom, name: 'Changelog' })).toContain('instructions')
    expect(
      refusalOf({ kind: EJobKind.Custom, name: 'Changelog', instructions: 'Write it.' }),
    ).toContain('cron')
  })
})
