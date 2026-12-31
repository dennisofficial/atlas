import { describe, expect, it } from 'bun:test'

import * as root from '../index'
import * as web from '../web/index'

const LIVE_PAYLOAD_EXPORTS = [
  'saidImageWireSchema',
  'saidFileWireSchema',
  'threadIdWireSchema',
  'commandSkillWireSchema',
  'wireThreadSchema',
  'wireEventSchema',
  'wireSessionNodeSchema',
  'MAX_MESSAGE_IMAGES',
  'BOOT_STEP_EVENT_TYPE',
  'EBootStep',
  'EBootStepState',
] as const

describe('the wire entries', () => {
  it.each(LIVE_PAYLOAD_EXPORTS)('export %s from the root and the web entry', (name) => {
    expect(root[name]).toBeDefined()
    expect(web[name]).toBe(root[name])
  })
})
