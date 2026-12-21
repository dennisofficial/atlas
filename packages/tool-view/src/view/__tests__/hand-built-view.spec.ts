import { describe, expect, it } from 'bun:test'

import { cloudFormatter } from '../../react/formatter'
import { ECallState } from '../../tool-runs'
import { ECallKind } from '../../tools/call-kind'
import { EDetail, EToolClass } from '../../tools/kinds'
import { ETargetKind, NO_MEASURE } from '../target'
import { ETone, type ToolView } from '../types'

const handBuilt: ToolView = {
  callId: 'call-1',
  threadId: undefined,
  name: 'bash',
  kind: ECallKind.Shell,
  class: EToolClass.Command,
  gather: null,
  state: ECallState.Ok,
  tone: ETone.Ok,
  target: { kind: ETargetKind.Text, value: 'bun test' },
  path: undefined,
  measure: NO_MEASURE,
  failed: false,
  metric: null,
  detail: { kind: EDetail.None, lines: [] },
  mcp: undefined,
  approval: undefined,
  elapsedMs: null,
  live: false,
}

describe('a view built by hand', () => {
  it('needs no label, as views from SDK 0.33 did not', () => {
    expect(handBuilt.label).toBeUndefined()
    expect(cloudFormatter.target(handBuilt).length).toBeGreaterThan(0)
  })
})
