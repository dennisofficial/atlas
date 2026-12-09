import { describe, expect, it } from 'bun:test'

import {
  notifyRoutinesChanged,
  routinesVersion,
  subscribeRoutinesVersion,
} from '../routine-changes'

describe('routine changes', () => {
  it('bumps the version and tells each listener', () => {
    const before = routinesVersion()
    let calls = 0
    const unsubscribe = subscribeRoutinesVersion(() => {
      calls += 1
    })
    notifyRoutinesChanged()
    expect(routinesVersion()).toBe(before + 1)
    expect(calls).toBe(1)
    unsubscribe()
    notifyRoutinesChanged()
    expect(calls).toBe(1)
  })
})
