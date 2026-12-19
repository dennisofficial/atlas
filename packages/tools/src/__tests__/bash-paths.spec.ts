import { describe, expect, it } from 'bun:test'

import { bashDescription } from '../bash-prose'

describe('the bash session paths contract', () => {
  it('names the scratch path without repeating the shared filesystem guide', () => {
    const description = bashDescription({ defaultTimeoutMs: 120_000, maximumTimeoutMs: 600_000 })
    expect(description).toContain('$ATLAS_SESSION_DIR/scratch')
    expect(description).not.toContain('$ATLAS_THREAD_DIR')
  })

  it('sends file work to the file tools and keeps bash for programs', () => {
    const description = bashDescription({ defaultTimeoutMs: 120_000, maximumTimeoutMs: 600_000 })

    expect(description).toContain(
      'Run a program: tests, builds, git, package managers. Do not use bash to read, search, create or change files.',
    )
    expect(description).toContain('Use read, grep, glob, write, edit and multi_edit for that.')
    expect(description).toContain('Create a scratch file with the write tool')
  })
})
