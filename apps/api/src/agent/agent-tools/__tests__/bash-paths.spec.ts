import { describe, expect, it } from 'bun:test'

import { bashDescription } from '../bash-prose'

describe('the bash session paths contract', () => {
  it('marks session and context directories shared and the thread directory private', () => {
    const description = bashDescription({ defaultTimeoutMs: 120_000, maximumTimeoutMs: 600_000 })

    expect(description).toContain('$ATLAS_SESSION_DIR is $ATLAS_HOME')
    expect(description).toContain(
      'The session and every sub-agent it spawns share that disk and its context folder',
    )
    expect(description).toContain(
      'A teammate runs in its own pod with its own clone and its own context folder',
    )
    expect(description).toContain('$ATLAS_THREAD_DIR is the private storage of the calling thread')
    expect(description).not.toContain('They are per-agent, not shared mutable state.')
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
