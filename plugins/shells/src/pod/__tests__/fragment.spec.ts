import { describe, expect, it } from 'bun:test'

import { EPromptGroup, type PromptContext } from '@dltech/atlas-core'

import { BackgroundShellsFragment } from '../fragment'

const promptOf = (groups: readonly EPromptGroup[]): PromptContext => ({
  groups: [...groups],
  provider: { id: 'anthropic', modelId: 'claude-sonnet-4-5' },
  projectDirectory: '/work',
})

const textOf = (groups: readonly EPromptGroup[]): string =>
  new BackgroundShellsFragment().text(promptOf(groups))

describe('the background shells fragment', () => {
  it('tells a sub-agent its answer waits for its last background shell', () => {
    const text = textOf([])

    expect(text).toContain('only after your last background shell ends')
    expect(text).toContain('shell_kill')
    expect(text).toContain('`service`')
  })

  it('keeps the sub-agent line out of the main thread', () => {
    const text = textOf([EPromptGroup.MainThread])

    expect(text).toContain('ending wakes you')
    expect(text).toContain('Never poll')
    expect(text).not.toContain('last background shell')
  })
})
