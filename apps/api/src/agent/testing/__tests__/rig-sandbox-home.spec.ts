import { join } from 'node:path'

import { describe, expect, it } from 'bun:test'

import { rigSandboxHomeOf } from '../rig-sandbox-home'

const PARENT = '/tmp/atlas-fault-rig-sandbox-home'

describe('rigSandboxHomeOf', () => {
  it('gives two simulated sessions distinct homes and context folders', () => {
    const first = rigSandboxHomeOf({ parent: PARENT, sessionId: 'session-a' })
    const second = rigSandboxHomeOf({ parent: PARENT, sessionId: 'session-b' })

    expect(first).toBe(join(PARENT, 'session-a'))
    expect(second).toBe(join(PARENT, 'session-b'))
    expect(join(first, 'context')).not.toBe(join(second, 'context'))
  })

  it('gives the same session the same home on a replacement host', () => {
    expect(rigSandboxHomeOf({ parent: PARENT, sessionId: 'session-a' })).toBe(
      rigSandboxHomeOf({ parent: PARENT, sessionId: 'session-a' }),
    )
  })

  it('keeps the pod home flat, with no sessions directory inside it', () => {
    const home = rigSandboxHomeOf({ parent: '/atlas/home', sessionId: 'session-a' })

    expect(home).toBe('/atlas/home/session-a')
    expect(home).not.toContain('/sessions/')
  })
})
