import { describe, expect, it } from 'bun:test'

import { ECallState, EDetail, ETone, ETargetKind } from '@dltech/atlas-tool-view'

import { cloudCardTitle } from '../cloud/formatter'
import { aShellView } from './fixture'

describe('cloudCardTitle', () => {
  it('keeps the command label of a recognised test run', () => {
    const view = aShellView({
      detail: { kind: EDetail.Tests, lines: [' 2 pass', ' 0 fail'] },
      target: { kind: ETargetKind.Tests, passed: 2, failed: 0 },
      label: 'Run the tool-view tests',
    })
    expect(cloudCardTitle(view).trim()).toBe('Run the tool-view tests')
  })

  it('keeps the command label of a failed typecheck', () => {
    const view = aShellView({
      state: ECallState.Failed,
      tone: ETone.Error,
      failed: true,
      target: { kind: ETargetKind.Typecheck, errors: 1, ok: false },
      label: 'Typecheck apps/web',
    })
    expect(cloudCardTitle(view)).toBe('Failed to run Typecheck apps/web')
  })

  it('falls back to the name without a label', () => {
    const view = aShellView({
      target: { kind: ETargetKind.Tests, passed: 1, failed: 0 },
      label: undefined,
    })
    expect(cloudCardTitle(view).trim()).toBe('bash')
  })
})
