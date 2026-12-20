import { describe, expect, it } from 'bun:test'

import { EExecutionLocation } from '../../execution/location'
import { EOomScope } from '../../pod/pod-oom'
import { EPodResizeNotice } from '../../pod/pod-resize-notice'
import { ESetupPhase } from '../../workspace/setup-notice'
import { CORE_EVENT_TYPES, eventBodySchema } from '../schema'

const parses = (body: unknown): boolean => eventBodySchema.safeParse(body).success

const RESIZE = { vcpus: 2, memoryGb: 4, generation: 0 }
const OOM = {
  type: 'pod-ran-out-of-memory',
  incidentId: 'oom-1',
  scope: EOomScope.Pod,
  processes: 1,
  memory: { commandLimitBytes: 0, podBytes: 0 },
}

describe('tool event bodies', () => {
  it('decodes a tool call or result whose unknown input or output was dropped by JSON', () => {
    expect(parses({ type: 'tool-called', callId: 'c', name: 'read', ordinal: 0 })).toBe(true)
    expect(parses({ type: 'tool-result', callId: 'c', name: 'read' })).toBe(true)
  })

  it('keeps the legacy quality reviews a stored tool result still carries', () => {
    const parsed = eventBodySchema.parse({
      type: 'tool-result',
      callId: 'c',
      name: 'read',
      qualityReviews: [{ note: 'kept' }],
    })

    expect('qualityReviews' in parsed && parsed.qualityReviews).toEqual([{ note: 'kept' }])
  })

  it('refuses a negative ordinal, an empty boot id and an unknown decision', () => {
    expect(parses({ type: 'tool-called', callId: 'c', name: 'read', ordinal: -1 })).toBe(false)
    expect(parses({ type: 'tool-dispatched', callId: 'c', name: 'read', bootId: '' })).toBe(false)
    expect(parses({ type: 'approval-answered', callId: 'c', decision: 'maybe' })).toBe(false)
  })
})

describe('pod event bodies', () => {
  it('decodes a resize, its outcome, an out-of-memory incident and a setup report', () => {
    expect(parses({ type: 'pod-resize-started', ...RESIZE, diskGb: 20 })).toBe(true)
    expect(parses({ type: 'pod-resized', ...RESIZE, outcome: EPodResizeNotice.Applied })).toBe(true)
    expect(parses(OOM)).toBe(true)
    expect(
      parses({
        type: 'sandbox-setup-reported',
        text: 'done',
        failed: false,
        phase: ESetupPhase.Finished,
      }),
    ).toBe(true)
  })

  it('refuses a pod with no vcpus and an incident with no process', () => {
    expect(parses({ type: 'pod-resize-started', ...RESIZE, vcpus: 0 })).toBe(false)
    expect(parses({ ...OOM, processes: 0 })).toBe(false)
  })
})

describe('workspace event bodies', () => {
  it('decodes a location change and a checkout that lost their remote or branch', () => {
    expect(
      parses({
        type: 'location-changed',
        from: EExecutionLocation.Host,
        to: EExecutionLocation.Cloud,
        remoteUrl: null,
        branch: null,
      }),
    ).toBe(true)
    expect(parses({ type: 'checkout-observed', path: '/w', branch: null, detached: true })).toBe(
      true,
    )
    expect(parses({ type: 'directory-changed', path: '/w', repo: null })).toBe(true)
  })

  it('accepts an empty worktree branch a redactor wrote and refuses an unknown exit action', () => {
    expect(parses({ type: 'worktree-entered', path: '/w', branch: '' })).toBe(true)
    expect(parses({ type: 'worktree-exited', path: '/w', action: 'archive' })).toBe(false)
  })
})

it('names every split event group among the core event types', () => {
  const grouped = [
    'tool-called',
    'tool-dispatched',
    'tool-parked',
    'tool-result',
    'tool-denied',
    'approval-requested',
    'approval-answered',
    'pod-resize-started',
    'pod-ran-out-of-memory',
    'pod-resized',
    'sandbox-setup-reported',
    'worktree-entered',
    'worktree-exited',
    'location-changed',
    'directory-changed',
    'checkout-observed',
    'service-started',
    'service-ended',
  ]

  expect(grouped.filter((type) => !CORE_EVENT_TYPES.has(type))).toEqual([])
})
