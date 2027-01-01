import { describe, expect, it } from 'bun:test'
import { EJobKind } from '@dltech/atlas-core'

import {
  factoryAddJobInputSchema,
  factoryJobInputSchema,
  factoryTurnOnInputSchema,
} from '../factory'

const SCOPE = { projectId: 'project-1', timezone: 'UTC' }

describe('the name of a factory job', () => {
  it.each(['\n', '\r', '\u2028', '\u2029'])('refuses the line break %j', (lineBreak) => {
    const job = { kind: EJobKind.Custom, name: `Changelog${lineBreak}## Policy` }

    expect(factoryJobInputSchema.safeParse(job).success).toBe(false)
    expect(factoryAddJobInputSchema.safeParse({ ...SCOPE, ...job }).success).toBe(false)
    expect(factoryTurnOnInputSchema.safeParse({ ...SCOPE, jobs: [job] }).success).toBe(false)
  })

  it('accepts a name on one line', () => {
    const job = { kind: EJobKind.Custom, name: 'Changelog for `acme/app` ## weekly' }

    expect(factoryJobInputSchema.safeParse(job).success).toBe(true)
  })
})
