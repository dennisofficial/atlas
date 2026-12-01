import { describe, expect, it } from 'bun:test'
import { EShellStatus } from '@dltech/atlas-core'
import type { ShellRow } from '@dltech/atlas-plugin-shells/core'

import {
  EShellTone,
  NO_OUTPUT_TEXT,
  shellOutputTextOf,
  shellRowViewOf,
  shellToneOf,
} from '../background-model'

const row = (overrides: Partial<ShellRow> = {}): ShellRow => ({
  shellId: 'sh_1',
  name: 'dev server',
  command: 'bun run dev',
  status: EShellStatus.Running,
  characters: 10,
  awaitingInput: false,
  changedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
})

describe('shellToneOf', () => {
  it('prefers awaiting input over the status', () => {
    expect(shellToneOf(row({ awaitingInput: true }))).toBe(EShellTone.AwaitingInput)
  })

  it('maps the statuses', () => {
    expect(shellToneOf(row())).toBe(EShellTone.Running)
    expect(shellToneOf(row({ status: EShellStatus.Killed }))).toBe(EShellTone.Failed)
    expect(shellToneOf(row({ status: EShellStatus.Overflowed }))).toBe(EShellTone.Failed)
    expect(shellToneOf(row({ status: EShellStatus.Exited }))).toBe(EShellTone.Settled)
  })
})

describe('shellRowViewOf', () => {
  it('shows the last non-blank output line', () => {
    const view = shellRowViewOf({ row: row(), tails: { sh_1: 'one\nready on 3000\n\n' } })
    expect(view.meta).toBe('ready on 3000')
    expect(view.tail).toBe('one\nready on 3000\n\n')
  })

  it('has no meta before any output', () => {
    const view = shellRowViewOf({ row: row(), tails: {} })
    expect(view.meta).toBeUndefined()
    expect(view.tail).toBe('')
  })
})

describe('shellOutputTextOf', () => {
  it('says so when there is no output', () => {
    expect(shellOutputTextOf(undefined)).toBe(NO_OUTPUT_TEXT)
    expect(shellOutputTextOf('')).toBe(NO_OUTPUT_TEXT)
    expect(shellOutputTextOf('hello')).toBe('hello')
  })
})
