import { describe, expect, it } from 'bun:test'

import type { ControlPlane } from '@dltech/atlas-control'
import { LogPort } from '@dltech/atlas-observability'

import { EHostFault, faultedPlane } from '../host-faults'

const HELD = 'fault-held'
const UNKNOWN = 'session-of-another-rig'

const planeKnowing = (sessionId: string) => {
  const posts: string[] = []
  const revokes: string[] = []
  const refuseUnknown = (asked: string) => {
    if (asked !== sessionId) throw new Error(`unknown session ${asked}`)
  }
  const plane = {
    post: async (params: { sessionId: string }) => {
      refuseUnknown(params.sessionId)
      posts.push(params.sessionId)
    },
    revoke: async (params: { sessionId: string }) => {
      refuseUnknown(params.sessionId)
      revokes.push(params.sessionId)
      return { ok: true }
    },
  } as unknown as ControlPlane
  return { plane, posts, revokes }
}

class RecordedLog extends LogPort {
  readonly messages: string[] = []

  record(entry: Parameters<LogPort['record']>[0]): void {
    this.messages.push(entry.message)
  }
}

const faulted = (args: { plane: ControlPlane; fault: EHostFault }) => {
  const log = new RecordedLog()
  const plane = faultedPlane({ ...args, log })
  const revoke = (sessionId: string) => plane.revoke({ sessionId, wantsHolder: true, epoch: 1 })
  return { revoke, logged: log.messages }
}

describe('the revoke faults of a rig host', () => {
  it('posts during the revoke of its own session after another rig asked for an unknown one', async () => {
    const { plane, posts, revokes } = planeKnowing(HELD)
    const { revoke, logged } = faulted({ plane, fault: EHostFault.PostDuringRevoke })

    await expect(revoke(UNKNOWN)).rejects.toThrow(`unknown session ${UNKNOWN}`)
    await revoke(HELD)
    await revoke(HELD)

    expect(posts).toEqual([HELD])
    expect(revokes).toEqual([HELD, HELD])
    expect(logged).toEqual(['fault: posted during revoke'])
  })

  it('throws twice for its own session after another rig asked for an unknown one', async () => {
    const { plane, revokes } = planeKnowing(HELD)
    const { revoke } = faulted({ plane, fault: EHostFault.RevokeThrowsTwice })

    await expect(revoke(UNKNOWN)).rejects.toThrow('injected revoke failure')
    await expect(revoke(HELD)).rejects.toThrow('injected revoke failure')
    await expect(revoke(HELD)).rejects.toThrow('injected revoke failure')
    await revoke(HELD)

    expect(revokes).toEqual([HELD])
  })
})
