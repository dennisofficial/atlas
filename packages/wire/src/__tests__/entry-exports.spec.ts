import { describe, expect, it } from 'bun:test'

import * as root from '../index'
import * as web from '../web/index'

const LIVE_PAYLOAD_EXPORTS = [
  'saidImageWireSchema',
  'saidFileWireSchema',
  'threadIdWireSchema',
  'seqSchema',
  'commandSkillWireSchema',
  'ETurnStatus',
  'runIdWireSchema',
  'callIdWireSchema',
  'sendIdWireSchema',
  'toSendId',
  'turnOutcomeWireSchema',
  'EStepEnd',
  'EWireRotationPhase',
  'rotationStateWireSchema',
] as const

describe('the wire entries', () => {
  it.each(LIVE_PAYLOAD_EXPORTS)('export %s from the root and the web entry', (name) => {
    expect(root[name]).toBeDefined()
    expect(web[name]).toBe(root[name])
  })

  it('keeps the step end values the client reads', () => {
    expect(Object.values(root.EStepEnd).map(String)).toEqual([
      'completed',
      'interrupted',
      'failed',
      'retried',
      'detached',
    ])
  })
})
