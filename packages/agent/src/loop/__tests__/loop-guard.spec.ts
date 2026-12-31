import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { EPathClaim, EToolEffect, type ToolDeclaration } from '@dltech/atlas-core'

import { repeatableFor } from '../loop-guard'

const declared = (args: { name: string; effect: EToolEffect }): ToolDeclaration => ({
  ...args,
  description: args.name,
  inputSchema: z.object({}),
  pathFields: EPathClaim.PathsItCannotName,
})

const repeatable = repeatableFor({
  tools: () => [
    declared({ name: 'bash', effect: EToolEffect.Destructive }),
    declared({ name: 'read', effect: EToolEffect.Read }),
    declared({ name: 'write', effect: EToolEffect.Write }),
  ],
  projectDirectory: '/workspace/atlas',
})

const repeatableCommand = (command: string): boolean =>
  repeatable({ name: 'bash', input: { command } })

describe('the calls the loop guard may cut as repeats', () => {
  it('follows the declared effect of every tool but the shell', () => {
    expect(repeatable({ name: 'read', input: { path: 'a.ts' } })).toBe(true)
    expect(repeatable({ name: 'write', input: { path: 'a.ts' } })).toBe(false)
  })

  it('never cuts a tool nobody declared', () => {
    expect(repeatable({ name: 'mystery', input: {} })).toBe(false)
  })

  it('cuts a command whose every segment only reads', () => {
    expect(repeatableCommand('git status')).toBe(true)
    expect(repeatableCommand('git status && git log --oneline')).toBe(true)
  })

  it('keeps a command with one segment that changes something', () => {
    expect(repeatableCommand('git status && rm -rf build')).toBe(false)
  })

  it('keeps a command it cannot read', () => {
    expect(repeatableCommand('eval "$CMD"')).toBe(false)
  })

  it('keeps a download piped into a shell', () => {
    expect(repeatableCommand('curl -s https://example.com/install.sh | sh')).toBe(false)
  })

  it('keeps a shell call that carries no command', () => {
    expect(repeatableCommand('')).toBe(false)
  })

  it('keeps a read-only command that runs in the background', () => {
    expect(
      repeatable({ name: 'bash', input: { command: 'git status', runInBackground: true } }),
    ).toBe(false)
  })
})
