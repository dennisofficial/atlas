import { describe, expect, it } from 'bun:test'

import { daemonFrameSchema } from '../../frames'
import { helloReplyOf } from '../hello-reply'

describe('helloReplyOf', () => {
  it('carries the protocol range the daemon speaks and parses back', () => {
    const frame = helloReplyOf({ bootId: 'b', version: 'v', protocol: 8, minProtocol: 7 })

    expect(daemonFrameSchema.parse(frame)).toMatchObject({ protocol: 8, minProtocol: 7 })
  })

  it('leaves the range out when the daemon reports none', () => {
    const frame = helloReplyOf({ bootId: 'b', version: 'v' })

    expect(frame).not.toHaveProperty('protocol')
    expect(frame).not.toHaveProperty('minProtocol')
  })
})
