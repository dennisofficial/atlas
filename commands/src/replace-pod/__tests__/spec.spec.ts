import { describe, expect, it } from 'bun:test'
import {
  composeCommands,
  ECommandGroup,
  ECommandRunsIn,
  EInvocation,
  listedCommands,
  parseInvocation,
} from '@dltech/atlas-commands'

import { REFUSAL_REPLACE_POD_TEXT, replacePod, replacePodArgs } from '../spec'

describe('replace-pod spec', () => {
  it('runs in the control plane with no inbox entry', () => {
    expect(replacePod.spec.name).toBe('replace-pod')
    expect(replacePod.spec.group).toBe(ECommandGroup.Session)
    expect(replacePod.spec.runsIn).toBe(ECommandRunsIn.Control)
  })

  it('accepts only an explicit confirmation', () => {
    expect(replacePodArgs.parse({ confirmed: true })).toEqual({ confirmed: true })
    expect(replacePodArgs.safeParse({}).success).toBe(false)
    expect(replacePodArgs.safeParse({ confirmed: false }).success).toBe(false)
    expect(replacePodArgs.safeParse({ confirmed: true, now: true }).success).toBe(false)
  })

  it('refuses typed text and points at the Replace pod button', () => {
    const commands = composeCommands([replacePod])
    for (const text of ['/replace-pod', '/replace-pod confirmed', '/replace-pod true']) {
      expect(parseInvocation({ text, commands, skills: [] })).toEqual({
        kind: EInvocation.Refused,
        name: 'replace-pod',
        reason: REFUSAL_REPLACE_POD_TEXT,
      })
    }
  })

  it('stays out of the slash catalogue', () => {
    expect(listedCommands([replacePod])).toEqual([])
  })
})
