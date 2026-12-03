import { describe, expect, test } from 'vitest'

import { frameQuery } from '../jev-label-frame'

describe('frameQuery', () => {
  test('keeps only classifier calls that carry their code', () => {
    const query = frameQuery({ since: '2026-12-01T00:00:00Z', policyId: 'single-responsibility' })

    expect(query).toContain('properties.code_withheld IS NULL')
    expect(query).not.toContain('code_withheld = true')
  })
})
