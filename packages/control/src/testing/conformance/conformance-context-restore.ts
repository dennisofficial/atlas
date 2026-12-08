import { beforeEach, describe, expect, it } from 'bun:test'

import type { ConformanceParams } from './conformance'
import { makeHarness, seedGranted, SESSION, T0, type Harness } from './support'

const T1 = new Date(Date.parse(T0) + 60_000).toISOString()

export function describeControlPlaneContextRestore(params: ConformanceParams): void {
  describe(`ControlPlane context restore marker (${params.name})`, () => {
    let harness: Harness

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      await seedGranted(harness)
    })

    it('has no pending restore on a fresh session', async () => {
      expect(await harness.plane.readContextRestorePending({ sessionId: SESSION })).toBeUndefined()
    })

    it('reads back the marker it set and consumes it once', async () => {
      expect(await harness.plane.markContextRestorePending({ sessionId: SESSION, at: T0 })).toBe(
        true,
      )
      const pendingAt = await harness.plane.readContextRestorePending({ sessionId: SESSION })
      expect(pendingAt).toBe(new Date(T0).toISOString())
      if (pendingAt === undefined) return
      expect(
        await harness.plane.consumeContextRestorePending({ sessionId: SESSION, pendingAt }),
      ).toBe(true)
      expect(
        await harness.plane.consumeContextRestorePending({ sessionId: SESSION, pendingAt }),
      ).toBe(false)
      expect(await harness.plane.readContextRestorePending({ sessionId: SESSION })).toBeUndefined()
    })

    it('keeps a newer marker when an older read tries to consume it', async () => {
      await harness.plane.markContextRestorePending({ sessionId: SESSION, at: T0 })
      const stale = await harness.plane.readContextRestorePending({ sessionId: SESSION })
      await harness.plane.markContextRestorePending({ sessionId: SESSION, at: T1 })
      if (stale === undefined) throw new Error('the marker was not set')
      expect(
        await harness.plane.consumeContextRestorePending({ sessionId: SESSION, pendingAt: stale }),
      ).toBe(false)
      expect(await harness.plane.readContextRestorePending({ sessionId: SESSION })).toBe(T1)
    })

    it('marks nothing on an unknown session', async () => {
      expect(await harness.plane.markContextRestorePending({ sessionId: 'nobody', at: T0 })).toBe(
        false,
      )
    })
  })
}
