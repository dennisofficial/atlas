import { describe, expect, it } from 'bun:test'

import { toEventId, toRunId, toThreadId } from '../../events/ids'
import { RECORD_ONLY_TYPES, type Hash, type RecordEvent } from '../event'
import { toLoopEvent } from '../loop-events'
import {
  latestResourceOf,
  loadedUnderCloudOf,
  repeatsLatestOf,
  resourceFingerprintOf,
  resourceLoadedSchema,
} from '../resource-loaded'

const HASH = 'a'.repeat(64) as Hash
const THREAD = toThreadId('t')
const RUN = toRunId('r')

let seq = 0

const loadedOf = (args: { resource: string; fingerprint: string; value: unknown }): RecordEvent => {
  seq += 1
  return {
    id: toEventId(`t:${seq}`),
    seq,
    threadId: THREAD,
    runId: RUN,
    depth: 0,
    at: '2026-11-20T12:00:00.000Z',
    epoch: 1,
    prevHash: HASH,
    type: 'resource-loaded',
    ...args,
  }
}

describe('resource-loaded', () => {
  it('parses a snapshot with a fingerprint and an opaque value', () => {
    const parsed = resourceLoadedSchema.safeParse({
      type: 'resource-loaded',
      resource: 'skills',
      fingerprint: 'i:0:unversioned:/w',
      value: { entries: [] },
    })
    expect(parsed.success).toBe(true)
  })

  it('refuses a snapshot with no fingerprint', () => {
    const parsed = resourceLoadedSchema.safeParse({
      type: 'resource-loaded',
      resource: 'skills',
      fingerprint: '',
      value: null,
    })
    expect(parsed.success).toBe(false)
  })

  it('is a record-only event the model never sees', () => {
    expect(RECORD_ONLY_TYPES.has('resource-loaded')).toBe(true)
    const event = loadedOf({
      resource: 'skills',
      fingerprint: 'i:0:unversioned:/w',
      value: [],
    })
    expect(toLoopEvent({ event })).toBeUndefined()
  })

  it('reads the last snapshot recorded for a resource', () => {
    const events = [
      loadedOf({ resource: 'skills', fingerprint: 'first', value: ['a'] }),
      loadedOf({ resource: 'crew', fingerprint: 'other', value: ['c'] }),
      loadedOf({ resource: 'skills', fingerprint: 'second', value: ['b'] }),
    ]
    expect(latestResourceOf({ events, resource: 'skills' })).toEqual({
      fingerprint: 'second',
      value: ['b'],
    })
  })

  it('finds nothing for a resource that was never recorded', () => {
    const events = [loadedOf({ resource: 'crew', fingerprint: 'other', value: [] })]
    expect(latestResourceOf({ events, resource: 'skills' })).toBeUndefined()
  })

  it('finds an announcement that repeats the newest event of its type', () => {
    const events = [
      loadedOf({ resource: 'skills', fingerprint: 'first', value: ['a'] }),
      loadedOf({ resource: 'skills', fingerprint: 'second', value: ['b'] }),
    ]
    const draft = {
      type: 'resource-loaded',
      value: ['b'],
      fingerprint: 'second',
      resource: 'skills',
    }
    expect(repeatsLatestOf({ events, draft })).toBe(true)
  })

  it('does not find a repeat of an older event, a changed body or a new type', () => {
    const events = [
      loadedOf({ resource: 'skills', fingerprint: 'first', value: ['a'] }),
      loadedOf({ resource: 'skills', fingerprint: 'second', value: ['b'] }),
    ]
    const older = {
      type: 'resource-loaded',
      resource: 'skills',
      fingerprint: 'first',
      value: ['a'],
    }
    expect(repeatsLatestOf({ events, draft: older })).toBe(false)
    const withoutValue = { type: 'resource-loaded', resource: 'skills' }
    expect(repeatsLatestOf({ events, draft: withoutValue })).toBe(false)
    expect(repeatsLatestOf({ events, draft: { type: 'skills-changed' } })).toBe(false)
  })

  it('builds a fingerprint that marks a watch with no seq as unarmed', () => {
    expect(
      resourceFingerprintOf({
        instance: 'i',
        seq: 3,
        cloud: 'v1|v2',
        directory: '/w',
      }),
    ).toBe('i:3:v1|v2:/w')
    expect(
      resourceFingerprintOf({ instance: 'i', seq: undefined, cloud: '', directory: '/w' }),
    ).toBe('i:unarmed::/w')
  })

  it('finds a fingerprint was loaded under a cloud string that holds its own colons', () => {
    const fingerprint = resourceFingerprintOf({
      instance: 'instance-1',
      seq: 4,
      cloud: '2:1700000000000|7:1700000000001',
      directory: '/work',
    })
    expect(
      loadedUnderCloudOf({
        fingerprint,
        cloud: '2:1700000000000|7:1700000000001',
        directory: '/work',
      }),
    ).toBe(true)
    expect(
      loadedUnderCloudOf({
        fingerprint,
        cloud: '3:1700000000000|7:1700000000001',
        directory: '/work',
      }),
    ).toBe(false)
    expect(
      loadedUnderCloudOf({
        fingerprint,
        cloud: '2:1700000000000|7:1700000000001',
        directory: '/elsewhere',
      }),
    ).toBe(false)
  })

  it('does not read a fingerprint with no cloud string as loaded under a known one', () => {
    expect(
      loadedUnderCloudOf({ fingerprint: 'reloaded', cloud: '1:1700000000000', directory: '/work' }),
    ).toBe(false)
    expect(
      loadedUnderCloudOf({
        fingerprint: resourceFingerprintOf({
          instance: 'i',
          seq: 0,
          cloud: 'unknown|unknown|unknown',
          directory: '/work',
        }),
        cloud: '1:1700000000000|2:1700000000001|3:1700000000002',
        directory: '/work',
      }),
    ).toBe(false)
  })
})
